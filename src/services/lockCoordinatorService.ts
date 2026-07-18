/**
 * What this file does:
 * Implements lock acquisition, renewal, release, stale expiration, fallback behavior, and ownership checks.
 * What calls it:
 * API routes in `src/app/api/locks/**` and `src/services/simulationService.ts`.
 * What it calls:
 * Repositories in `src/repositories/**`, auth guards in `src/lib/auth/permissions.ts`, and Prisma transactions.
 * One thing a junior engineer would likely get wrong:
 * Putting the lock algorithm directly in route handlers, which makes concurrency rules untestable and easy to duplicate incorrectly.
 */

import { assertCanManageLease } from "@/lib/auth/permissions";
import { prisma as db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/apiError";
import {
  createAuditEvent,
  createLease,
  findLeaseById,
  listExpiredActiveLeases,
  markLeaseExpired,
  markLeaseReleased,
  renewLease
} from "@/repositories/lockLeaseRepository";
import {
  assignActiveHolder,
  clearActiveHolder,
  ensureScope,
  incrementScopeVersion,
  lockScopeRow
} from "@/repositories/lockScopeRepository";
import { LockAcquireOutcome, Session } from "@/types/lock";

type AcquireLockInput = {
  scopeType: "RESOURCE" | "USER" | "JOB";
  scopeKey: string;
  displayName: string;
  mode: "PESSIMISTIC" | "OPTIMISTIC";
  ttlSeconds: number;
  fallbackStrategy: "RETURN_CONFLICT" | "QUEUE_RETRY" | "READ_ONLY_SNAPSHOT";
  expectedVersion?: number;
  metadata?: Record<string, string>;
};

type RenewLockInput = {
  ttlSeconds: number;
};

type ReleaseLockInput = {
  reason?: string;
};

function buildFallback(
  strategy: AcquireLockInput["fallbackStrategy"],
  reason: string
): LockAcquireOutcome["fallback"] {
  switch (strategy) {
    case "QUEUE_RETRY":
      return {
        strategy,
        retryAfterSeconds: 5,
        message: `Lock busy: ${reason}. Queue a retry with backoff.`
      };
    case "READ_ONLY_SNAPSHOT":
      return {
        strategy,
        message: `Lock busy: ${reason}. Continue in read-only mode.`
      };
    default:
      return {
        strategy,
        message: `Lock busy: ${reason}. Return a conflict to the caller.`
      };
  }
}

export async function acquireLock(
  session: Session,
  input: AcquireLockInput
): Promise<LockAcquireOutcome> {
  return db.$transaction(async (tx) => {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + input.ttlSeconds * 1_000);
    const scope = await ensureScope(tx, {
      scopeType: input.scopeType,
      scopeKey: input.scopeKey,
      displayName: input.displayName,
      metadata: input.metadata
    });

    await createAuditEvent(tx, {
      scopeId: scope.id,
      actorUserId: session.user.userId,
      eventType: "ACQUIRE_REQUESTED",
      message: `Requested ${input.mode.toLowerCase()} lock for ${input.scopeType}:${input.scopeKey}.`,
      payload: input
    });

    const lockedScope = await lockScopeRow(tx, scope.id);

    if (!lockedScope) {
      throw new ApiError(500, "SCOPE_LOCK_FAILED", "Failed to load the requested scope.");
    }

    const activeLeaseStillValid =
      lockedScope.activeLeaseId &&
      lockedScope.activeLeaseExpiresAt &&
      lockedScope.activeLeaseExpiresAt > now;

    if (activeLeaseStillValid) {
      const failedLease = await createLease(tx, {
        scopeId: scope.id,
        ownerUserId: session.user.userId,
        mode: input.mode,
        fallbackStrategy: input.fallbackStrategy,
        status: "FAILED",
        expiresAt,
        expectedVersion: input.expectedVersion,
        failureReason: "Another service currently holds the pessimistic lease.",
        metadata: input.metadata
      });

      const fallback = buildFallback(
        input.fallbackStrategy,
        "another active service holds the lease"
      );

      await createAuditEvent(tx, {
        scopeId: scope.id,
        lockId: failedLease.id,
        actorUserId: session.user.userId,
        eventType: "ACQUIRE_REJECTED",
        message: "Rejected because an active pessimistic lease already exists.",
        payload: {
          currentOwnerUserId: lockedScope.activeOwnerUserId,
          activeLeaseExpiresAt: lockedScope.activeLeaseExpiresAt?.toISOString() ?? null
        }
      });

      await createAuditEvent(tx, {
        scopeId: scope.id,
        lockId: failedLease.id,
        actorUserId: session.user.userId,
        eventType: "FALLBACK_TRIGGERED",
        message: fallback.message,
        payload: fallback
      });

      return {
        ok: false,
        status: "CONFLICT",
        mode: input.mode,
        scopeType: input.scopeType,
        scopeKey: input.scopeKey,
        fallback,
        conflictReason: "ACTIVE_LEASE_PRESENT"
      };
    }

    if (
      lockedScope.activeLeaseId &&
      lockedScope.activeLeaseExpiresAt &&
      lockedScope.activeLeaseExpiresAt <= now
    ) {
      await clearActiveHolder(tx, scope.id, now);
    }

    if (input.mode === "OPTIMISTIC") {
      if (input.expectedVersion === undefined) {
        throw new ApiError(
          400,
          "EXPECTED_VERSION_REQUIRED",
          "Optimistic acquisition requires an expectedVersion."
        );
      }

      if (lockedScope.version !== input.expectedVersion) {
        const failedLease = await createLease(tx, {
          scopeId: scope.id,
          ownerUserId: session.user.userId,
          mode: input.mode,
          fallbackStrategy: input.fallbackStrategy,
          status: "FAILED",
          expiresAt,
          expectedVersion: input.expectedVersion,
          failureReason: `Version mismatch. Expected ${input.expectedVersion}, found ${lockedScope.version}.`,
          metadata: input.metadata
        });

        const fallback = buildFallback(input.fallbackStrategy, "the optimistic version changed");

        await createAuditEvent(tx, {
          scopeId: scope.id,
          lockId: failedLease.id,
          actorUserId: session.user.userId,
          eventType: "ACQUIRE_REJECTED",
          message: "Rejected because the optimistic version did not match.",
          payload: {
            expectedVersion: input.expectedVersion,
            actualVersion: lockedScope.version
          }
        });

        await createAuditEvent(tx, {
          scopeId: scope.id,
          lockId: failedLease.id,
          actorUserId: session.user.userId,
          eventType: "FALLBACK_TRIGGERED",
          message: fallback.message,
          payload: fallback
        });

        return {
          ok: false,
          status: "CONFLICT",
          mode: input.mode,
          scopeType: input.scopeType,
          scopeKey: input.scopeKey,
          fallback,
          conflictReason: "VERSION_CONFLICT"
        };
      }

      const updatedScope = await incrementScopeVersion(tx, scope.id);
      const lease = await createLease(tx, {
        scopeId: scope.id,
        ownerUserId: session.user.userId,
        mode: input.mode,
        fallbackStrategy: input.fallbackStrategy,
        status: "ACTIVE",
        expiresAt,
        expectedVersion: input.expectedVersion,
        grantedVersion: updatedScope.version,
        metadata: input.metadata
      });

      await createAuditEvent(tx, {
        scopeId: scope.id,
        lockId: lease.id,
        actorUserId: session.user.userId,
        eventType: "ACQUIRED",
        message: `Optimistic lock acquired at version ${updatedScope.version}.`,
        payload: {
          grantedVersion: updatedScope.version
        }
      });

      return {
        ok: true,
        lockId: lease.id,
        token: lease.token,
        status: "ACQUIRED",
        mode: input.mode,
        scopeType: input.scopeType,
        scopeKey: input.scopeKey,
        expiresAt: lease.expiresAt.toISOString(),
        grantedVersion: updatedScope.version
      };
    }

    const lease = await createLease(tx, {
      scopeId: scope.id,
      ownerUserId: session.user.userId,
      mode: input.mode,
      fallbackStrategy: input.fallbackStrategy,
      status: "ACTIVE",
      expiresAt,
      expectedVersion: input.expectedVersion,
      grantedVersion: lockedScope.version,
      metadata: input.metadata
    });

    await assignActiveHolder(tx, {
      scopeId: scope.id,
      leaseId: lease.id,
      ownerUserId: session.user.userId,
      expiresAt
    });

    await createAuditEvent(tx, {
      scopeId: scope.id,
      lockId: lease.id,
      actorUserId: session.user.userId,
      eventType: "ACQUIRED",
      message: "Pessimistic lock acquired.",
      payload: {
        expiresAt: expiresAt.toISOString()
      }
    });

    return {
      ok: true,
      lockId: lease.id,
      token: lease.token,
      status: "ACQUIRED",
      mode: input.mode,
      scopeType: input.scopeType,
      scopeKey: input.scopeKey,
      expiresAt: lease.expiresAt.toISOString(),
      grantedVersion: lockedScope.version
    };
  });
}

export async function renewLock(session: Session, lockId: string, input: RenewLockInput) {
  const lease = await findLeaseById(lockId);

  if (!lease) {
    throw new ApiError(404, "LOCK_NOT_FOUND", "The requested lock was not found.");
  }

  assertCanManageLease(session, lease.ownerUserId);

  if (lease.status !== "ACTIVE") {
    throw new ApiError(409, "LOCK_NOT_ACTIVE", "Only active locks can be renewed.");
  }

  const now = new Date();
  if (lease.expiresAt <= now) {
    throw new ApiError(409, "LOCK_EXPIRED", "Expired locks must be reacquired, not renewed.");
  }

  return db.$transaction(async (tx) => {
    const lockedScope = await lockScopeRow(tx, lease.scopeId);
    const currentLease = await tx.lockLease.findUnique({
      where: { id: lease.id }
    });

    if (!lockedScope || !currentLease || currentLease.status !== "ACTIVE") {
      throw new ApiError(409, "LOCK_NOT_ACTIVE", "Only active locks can be renewed.");
    }

    if (currentLease.expiresAt <= now) {
      throw new ApiError(409, "LOCK_EXPIRED", "Expired locks must be reacquired, not renewed.");
    }

    const nextExpiry = new Date(now.getTime() + input.ttlSeconds * 1_000);
    const renewedLease = await renewLease(tx, lease.id, nextExpiry);

    if (lease.mode === "PESSIMISTIC" && lockedScope.activeLeaseId === lease.id) {
      // We update the scope lease expiry inside the same transaction so the visible holder state stays consistent.
      await assignActiveHolder(tx, {
        scopeId: lease.scopeId,
        leaseId: lease.id,
        ownerUserId: lease.ownerUserId,
        expiresAt: nextExpiry
      });
    }

    await createAuditEvent(tx, {
      scopeId: lease.scopeId,
      lockId: lease.id,
      actorUserId: session.user.userId,
      eventType: "RENEWED",
      message: `Lease renewed until ${nextExpiry.toISOString()}.`,
      payload: {
        ttlSeconds: input.ttlSeconds
      }
    });

    return renewedLease;
  });
}

export async function releaseLock(session: Session, lockId: string, input: ReleaseLockInput) {
  const lease = await findLeaseById(lockId);

  if (!lease) {
    throw new ApiError(404, "LOCK_NOT_FOUND", "The requested lock was not found.");
  }

  assertCanManageLease(session, lease.ownerUserId);

  if (lease.status !== "ACTIVE") {
    throw new ApiError(409, "LOCK_NOT_ACTIVE", "Only active locks can be released.");
  }

  return db.$transaction(async (tx) => {
    const lockedScope = await lockScopeRow(tx, lease.scopeId);
    const currentLease = await tx.lockLease.findUnique({
      where: { id: lease.id }
    });

    if (!currentLease || currentLease.status !== "ACTIVE") {
      throw new ApiError(409, "LOCK_NOT_ACTIVE", "Only active locks can be released.");
    }

    const releasedLease = await markLeaseReleased(tx, lease.id);

    if (lease.mode === "PESSIMISTIC" && lockedScope?.activeLeaseId === lease.id) {
      await clearActiveHolder(tx, lease.scopeId, new Date());
    }

    await createAuditEvent(tx, {
      scopeId: lease.scopeId,
      lockId: lease.id,
      actorUserId: session.user.userId,
      eventType: "RELEASED",
      message: input.reason
        ? `Lease released: ${input.reason}`
        : "Lease released by owner or operator.",
      payload: {
        reason: input.reason ?? null
      }
    });

    return releasedLease;
  });
}

export async function expireStaleLocks(session: Session) {
  const staleLeases = await listExpiredActiveLeases(new Date());
  const expiredLockIds: string[] = [];

  for (const lease of staleLeases) {
    const result = await db.$transaction(async (tx) => {
      const lockedScope = await lockScopeRow(tx, lease.scopeId);
      const currentLease = await tx.lockLease.findUnique({
        where: { id: lease.id }
      });
      const now = new Date();

      if (!lockedScope) {
        return null;
      }

      if (!currentLease || currentLease.status !== "ACTIVE" || currentLease.expiresAt > now) {
        return null;
      }

      await markLeaseExpired(tx, currentLease.id);

      // SENIOR NOTE: stale-lock cleanup must be idempotent because multiple sweepers might run at once in production.
      if (lockedScope.activeLeaseId === currentLease.id) {
        await clearActiveHolder(tx, lease.scopeId, now);
      }

      await createAuditEvent(tx, {
        scopeId: lease.scopeId,
        lockId: currentLease.id,
        actorUserId: session.user.userId,
        eventType: "EXPIRED",
        message: "Lease expired during stale-lock sweep.",
        payload: {
          previousExpiry: currentLease.expiresAt.toISOString()
        }
      });

      return currentLease.id;
    });

    if (result) {
      expiredLockIds.push(result);
    }
  }

  return {
    expiredCount: expiredLockIds.length,
    expiredLockIds
  };
}
