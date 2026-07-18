/**
 * What this file does:
 * Persists lock leases and audit events, and provides dashboard queries over lock history.
 * What calls it:
 * `src/services/lockCoordinatorService.ts` and `src/services/dashboardService.ts`.
 * What it calls:
 * `src/lib/db/prisma.ts` and Prisma transaction APIs.
 * One thing a junior engineer would likely get wrong:
 * Updating lease status without writing an audit event, which erases the history needed to debug race conditions later.
 */

import { Prisma, PrismaClient } from "@prisma/client";

import { prisma } from "@/lib/db/prisma";
import {
  FallbackStrategy,
  LockEventType,
  LockMode,
  LockStatus
} from "@/types/lock";

type DbClient = Prisma.TransactionClient | PrismaClient;

type CreateLeaseInput = {
  scopeId: string;
  ownerUserId: string;
  mode: LockMode;
  fallbackStrategy: FallbackStrategy;
  status: LockStatus;
  expiresAt: Date;
  expectedVersion?: number;
  grantedVersion?: number;
  failureReason?: string;
  metadata?: Record<string, string>;
};

export async function createLease(client: DbClient, input: CreateLeaseInput) {
  return client.lockLease.create({
    data: {
      scopeId: input.scopeId,
      ownerUserId: input.ownerUserId,
      // SENIOR NOTE: ownership is recorded on every lease row so audits and viewer-level filtering do not depend on the mutable scope row.
      token: crypto.randomUUID(),
      mode: input.mode,
      fallbackStrategy: input.fallbackStrategy,
      status: input.status,
      expiresAt: input.expiresAt,
      expectedVersion: input.expectedVersion,
      grantedVersion: input.grantedVersion,
      failureReason: input.failureReason,
      metadata: input.metadata
    }
  });
}

export async function renewLease(client: DbClient, leaseId: string, expiresAt: Date) {
  return client.lockLease.update({
    where: { id: leaseId },
    data: {
      expiresAt,
      renewedAt: new Date()
    }
  });
}

export async function markLeaseReleased(client: DbClient, leaseId: string) {
  return client.lockLease.update({
    where: { id: leaseId },
    data: {
      status: "RELEASED",
      releasedAt: new Date()
    }
  });
}

export async function markLeaseExpired(client: DbClient, leaseId: string) {
  return client.lockLease.update({
    where: { id: leaseId },
    data: {
      status: "EXPIRED",
      releasedAt: new Date()
    }
  });
}

export async function findLeaseById(leaseId: string) {
  return prisma.lockLease.findUnique({
    where: { id: leaseId },
    include: {
      owner: true,
      scope: true
    }
  });
}

export async function createAuditEvent(
  client: DbClient,
  input: {
    scopeId?: string;
    lockId?: string;
    actorUserId?: string;
    eventType: LockEventType;
    message: string;
    payload?: Prisma.InputJsonValue;
  }
) {
  return client.lockAuditEvent.create({
    data: {
      scopeId: input.scopeId,
      lockId: input.lockId,
      actorUserId: input.actorUserId,
      eventType: input.eventType,
      message: input.message,
      payload: input.payload
    }
  });
}

export async function listVisibleLocks(params: {
  limit: number;
  ownerUserId?: string;
  includeHistory: boolean;
}) {
  return prisma.lockLease.findMany({
    where: {
      // Viewer-level isolation happens in the query itself so another user's lock data is never fetched for that session.
      ...(params.ownerUserId ? { ownerUserId: params.ownerUserId } : {}),
      ...(params.includeHistory ? {} : { status: "ACTIVE" })
    },
    orderBy: [{ acquiredAt: "desc" }],
    take: params.limit,
    include: {
      owner: true,
      scope: true
    }
  });
}

export async function listRecentEvents(limit = 30, ownerUserId?: string) {
  return prisma.lockAuditEvent.findMany({
    where: ownerUserId
      ? {
          OR: [
            {
              actorUserId: ownerUserId
            },
            {
              lock: {
                ownerUserId
              }
            }
          ]
        }
      : undefined,
    orderBy: [{ createdAt: "desc" }],
    take: limit,
    include: {
      actor: true
    }
  });
}

export async function listExpiredActiveLeases(now: Date) {
  return prisma.lockLease.findMany({
    where: {
      status: "ACTIVE",
      expiresAt: {
        lte: now
      }
    },
    include: {
      scope: true
    }
  });
}
