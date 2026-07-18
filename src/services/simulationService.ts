/**
 * What this file does:
 * Runs concurrent lock-acquisition simulations and records the aggregate outcome for the dashboard.
 * What calls it:
 * `src/app/api/simulations/run/route.ts`.
 * What it calls:
 * `src/services/lockCoordinatorService.ts`, demo user data, and simulation repositories.
 * One thing a junior engineer would likely get wrong:
 * Simulating concurrency sequentially in a loop, which never exercises the race the system is meant to teach.
 */

import { demoUsers } from "@/data/demoUsers";
import { assertPermission } from "@/lib/auth/permissions";
import { prisma } from "@/lib/db/prisma";
import { createAuditEvent } from "@/repositories/lockLeaseRepository";
import { ensureScope } from "@/repositories/lockScopeRepository";
import {
  createSimulationRun,
  finishSimulationRun
} from "@/repositories/simulationRunRepository";
import { acquireLock, releaseLock } from "@/services/lockCoordinatorService";
import { Session } from "@/types/lock";

type SimulationInput = {
  scopeType: "RESOURCE" | "USER" | "JOB";
  scopeKey: string;
  displayName: string;
  mode: "PESSIMISTIC" | "OPTIMISTIC";
  actorCount: number;
  ttlSeconds: number;
  jitterMs: number;
  holdMs: number;
  fallbackStrategy: "RETURN_CONFLICT" | "QUEUE_RETRY" | "READ_ONLY_SNAPSHOT";
  expectedVersion?: number;
};

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runSimulation(session: Session, input: SimulationInput) {
  assertPermission(session, "simulations:run");

  const scope = await prisma.$transaction((tx) =>
    ensureScope(tx, {
      scopeType: input.scopeType,
      scopeKey: input.scopeKey,
      displayName: input.displayName
    })
  );

  const run = await createSimulationRun({
    scopeId: scope.id,
    requestedByUserId: session.user.userId,
    mode: input.mode,
    actorCount: input.actorCount
  });

  const actors = Array.from({ length: input.actorCount }, (_, index) => ({
    actorIndex: index + 1,
    session: {
      user: demoUsers[index % demoUsers.length]
    }
  }));
  // SENIOR NOTE: optimistic actors intentionally share the same expected version so the simulation demonstrates compare-and-swap conflicts.

  const results = await Promise.all(
    actors.map(async (actor, index) => {
      const jitter = Math.floor((index / Math.max(input.actorCount, 1)) * input.jitterMs);
      await delay(jitter);

      const acquisition = await acquireLock(actor.session, {
        scopeType: input.scopeType,
        scopeKey: input.scopeKey,
        displayName: input.displayName,
        mode: input.mode,
        ttlSeconds: input.ttlSeconds,
        fallbackStrategy: input.fallbackStrategy,
        expectedVersion: input.mode === "OPTIMISTIC" ? input.expectedVersion : undefined
      });

      if (acquisition.ok && acquisition.lockId && input.mode === "PESSIMISTIC") {
        await delay(input.holdMs);
        await releaseLock(actor.session, acquisition.lockId, {
          reason: `Simulation actor ${actor.actorIndex} finished work.`
        });
      }

      return {
        actorIndex: actor.actorIndex,
        userId: actor.session.user.userId,
        status: acquisition.status,
        lockId: acquisition.lockId ?? null,
        fallback: acquisition.fallback ?? null,
        grantedVersion: acquisition.grantedVersion ?? null
      };
    })
  );

  const successCount = results.filter((result) => result.status === "ACQUIRED").length;
  const failureCount = results.length - successCount;

  await finishSimulationRun(run.id, {
    successCount,
    failureCount,
    summary: {
      requestedBy: session.user.userId,
      results
    }
  });

  await prisma.$transaction(async (tx) => {
    await createAuditEvent(tx, {
      scopeId: scope.id,
      actorUserId: session.user.userId,
      eventType: "SIMULATION_RECORDED",
      message: `Simulation completed with ${successCount} successes and ${failureCount} conflicts.`,
      payload: {
        simulationRunId: run.id,
        actorCount: input.actorCount
      }
    });
  });

  return {
    simulationRunId: run.id,
    successCount,
    failureCount,
    results
  };
}
