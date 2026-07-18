/**
 * What this file does:
 * Builds the dashboard snapshot from scopes, locks, events, and simulation runs with role-aware filtering.
 * What calls it:
 * `src/app/api/locks/route.ts` and the dashboard page via that API.
 * What it calls:
 * Repository query functions and authorization helpers.
 * One thing a junior engineer would likely get wrong:
 * Returning every lock to every user and assuming the UI will hide the sensitive ones later.
 */

import { canViewAllLocks } from "@/lib/auth/permissions";
import { listRecentEvents, listVisibleLocks } from "@/repositories/lockLeaseRepository";
import { listScopes } from "@/repositories/lockScopeRepository";
import { listRecentSimulationRuns } from "@/repositories/simulationRunRepository";
import { DashboardSnapshot, Session } from "@/types/lock";

export async function getDashboardSnapshot(
  session: Session,
  input: {
    includeHistory: boolean;
    limit: number;
  }
): Promise<DashboardSnapshot> {
  const ownerFilter = canViewAllLocks(session) ? undefined : session.user.userId;
  // SENIOR NOTE: authorization is enforced before querying so restricted users never receive rows that the UI merely "hides".

  const [scopes, locks, events, simulations] = await Promise.all([
    listScopes(input.limit, ownerFilter),
    listVisibleLocks({
      limit: input.limit,
      includeHistory: input.includeHistory,
      ownerUserId: ownerFilter
    }),
    listRecentEvents(30, ownerFilter),
    listRecentSimulationRuns(10, ownerFilter)
  ]);

  return {
    session: session.user,
    scopes: scopes.map((scope) => ({
      id: scope.id,
      scopeType: scope.scopeType,
      scopeKey: scope.scopeKey,
      displayName: scope.displayName,
      version: scope.version,
      activeMode: scope.activeMode,
      activeOwnerUserId: scope.activeOwnerUserId,
      activeLeaseExpiresAt: scope.activeLeaseExpiresAt?.toISOString() ?? null
    })),
    locks: locks.map((lock) => ({
      id: lock.id,
      token: lock.token,
      scopeType: lock.scope.scopeType,
      scopeKey: lock.scope.scopeKey,
      displayName: lock.scope.displayName,
      ownerUserId: lock.ownerUserId,
      ownerName: lock.owner.name,
      mode: lock.mode,
      status: lock.status,
      expiresAt: lock.expiresAt.toISOString(),
      fallbackStrategy: lock.fallbackStrategy,
      grantedVersion: lock.grantedVersion,
      acquiredAt: lock.acquiredAt.toISOString(),
      renewedAt: lock.renewedAt?.toISOString() ?? null
    })),
    events: events.map((event) => ({
      id: event.id,
      eventType: event.eventType,
      message: event.message,
      createdAt: event.createdAt.toISOString(),
      actorName: event.actor?.name ?? null
    })),
    simulations: simulations.map((run) => ({
      id: run.id,
      mode: run.mode,
      actorCount: run.actorCount,
      successCount: run.successCount,
      failureCount: run.failureCount,
      startedAt: run.startedAt.toISOString(),
      finishedAt: run.finishedAt?.toISOString() ?? null
    }))
  };
}
