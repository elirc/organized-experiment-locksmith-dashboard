/**
 * What this file does:
 * Owns all persistence concerns for lock scopes, including row-level scope locking for atomic coordination.
 * What calls it:
 * `src/services/lockCoordinatorService.ts`, `src/services/dashboardService.ts`, and `src/services/simulationService.ts`.
 * What it calls:
 * `src/lib/db/prisma.ts` and Prisma transaction APIs.
 * One thing a junior engineer would likely get wrong:
 * Checking scope state without a transaction lock, which creates a race between "read active holder" and "write new holder".
 */

import { Prisma, PrismaClient } from "@prisma/client";

import { prisma } from "@/lib/db/prisma";
import { ScopeType } from "@/types/lock";

type DbClient = Prisma.TransactionClient | PrismaClient;

type ScopeSeed = {
  scopeType: ScopeType;
  scopeKey: string;
  displayName: string;
  metadata?: Record<string, string>;
};

type LockedScopeRow = {
  id: string;
  scopeType: ScopeType;
  scopeKey: string;
  displayName: string;
  version: number;
  activeLeaseId: string | null;
  activeOwnerUserId: string | null;
  activeMode: "PESSIMISTIC" | "OPTIMISTIC" | null;
  activeLeaseExpiresAt: Date | null;
};

export async function ensureScope(client: DbClient, seed: ScopeSeed) {
  return client.lockScope.upsert({
    where: {
      scopeType_scopeKey: {
        scopeType: seed.scopeType,
        scopeKey: seed.scopeKey
      }
    },
    update: {
      displayName: seed.displayName,
      metadata: seed.metadata
    },
    create: {
      scopeType: seed.scopeType,
      scopeKey: seed.scopeKey,
      displayName: seed.displayName,
      metadata: seed.metadata
    }
  });
}

export async function lockScopeRow(client: DbClient, scopeId: string) {
  // SENIOR NOTE: `FOR UPDATE` is the line that prevents two services from both deciding they won the same pessimistic lease.
  const rows = await client.$queryRaw<LockedScopeRow[]>(Prisma.sql`
    SELECT
      id,
      "scopeType",
      "scopeKey",
      "displayName",
      version,
      "activeLeaseId",
      "activeOwnerUserId",
      "activeMode",
      "activeLeaseExpiresAt"
    FROM "LockScope"
    WHERE id = ${scopeId}
    FOR UPDATE
  `);

  return rows[0] ?? null;
}

export async function clearActiveHolder(client: DbClient, scopeId: string, now: Date) {
  return client.lockScope.update({
    where: { id: scopeId },
    data: {
      activeLeaseId: null,
      activeOwnerUserId: null,
      activeMode: null,
      activeLeaseExpiresAt: null,
      lastTransitionAt: now
    }
  });
}

export async function assignActiveHolder(
  client: DbClient,
  params: {
    scopeId: string;
    leaseId: string;
    ownerUserId: string;
    expiresAt: Date;
  }
) {
  return client.lockScope.update({
    where: { id: params.scopeId },
    data: {
      activeLeaseId: params.leaseId,
      activeOwnerUserId: params.ownerUserId,
      activeMode: "PESSIMISTIC",
      activeLeaseExpiresAt: params.expiresAt,
      // We update the transition timestamp here so the dashboard can sort by real coordination activity, not just row creation.
      lastTransitionAt: new Date()
    }
  });
}

export async function incrementScopeVersion(client: DbClient, scopeId: string) {
  return client.lockScope.update({
    where: { id: scopeId },
    data: {
      version: {
        increment: 1
      },
      lastTransitionAt: new Date()
    }
  });
}

export async function listScopes(limit = 25, ownerUserId?: string) {
  return prisma.lockScope.findMany({
    where: ownerUserId
      ? {
          OR: [
            {
              activeOwnerUserId: ownerUserId
            },
            {
              leases: {
                some: {
                  ownerUserId
                }
              }
            }
          ]
        }
      : undefined,
    orderBy: [{ updatedAt: "desc" }],
    take: limit
  });
}

export async function getScopeByKey(scopeType: ScopeType, scopeKey: string) {
  return prisma.lockScope.findUnique({
    where: {
      scopeType_scopeKey: {
        scopeType,
        scopeKey
      }
    }
  });
}
