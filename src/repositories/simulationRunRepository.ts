/**
 * What this file does:
 * Persists simulation runs so the dashboard can compare concurrency experiments over time.
 * What calls it:
 * `src/services/simulationService.ts` and `src/services/dashboardService.ts`.
 * What it calls:
 * `src/lib/db/prisma.ts`.
 * One thing a junior engineer would likely get wrong:
 * Treating simulations as throwaway output and losing the history that helps explain why a concurrency policy behaved a certain way.
 */

import { prisma } from "@/lib/db/prisma";
import { LockMode } from "@/types/lock";

export async function createSimulationRun(input: {
  scopeId: string;
  requestedByUserId: string;
  mode: LockMode;
  actorCount: number;
}) {
  return prisma.simulationRun.create({
    data: input
  });
}

export async function finishSimulationRun(
  runId: string,
  input: {
    successCount: number;
    failureCount: number;
    summary: Record<string, unknown>;
  }
) {
  return prisma.simulationRun.update({
    where: { id: runId },
    data: {
      successCount: input.successCount,
      failureCount: input.failureCount,
      summary: input.summary,
      finishedAt: new Date()
    }
  });
}

export async function listRecentSimulationRuns(limit = 10, requestedByUserId?: string) {
  return prisma.simulationRun.findMany({
    where: requestedByUserId
      ? {
          requestedByUserId
        }
      : undefined,
    orderBy: [{ startedAt: "desc" }],
    take: limit
  });
}
