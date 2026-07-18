import { beforeEach, describe, expect, it, vi } from "vitest";

const findLeaseByIdMock = vi.fn();
const createAuditEventMock = vi.fn();
const createLeaseMock = vi.fn();
const listExpiredActiveLeasesMock = vi.fn();
const markLeaseExpiredMock = vi.fn();
const markLeaseReleasedMock = vi.fn();
const renewLeaseMock = vi.fn();
const transactionMock = vi.fn();

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    $transaction: transactionMock
  }
}));

vi.mock("@/repositories/lockScopeRepository", () => ({
  assignActiveHolder: vi.fn(),
  clearActiveHolder: vi.fn(),
  ensureScope: vi.fn(),
  incrementScopeVersion: vi.fn(),
  lockScopeRow: vi.fn()
}));

vi.mock("@/repositories/lockLeaseRepository", () => ({
  createAuditEvent: createAuditEventMock,
  createLease: createLeaseMock,
  findLeaseById: findLeaseByIdMock,
  listExpiredActiveLeases: listExpiredActiveLeasesMock,
  markLeaseExpired: markLeaseExpiredMock,
  markLeaseReleased: markLeaseReleasedMock,
  renewLease: renewLeaseMock
}));

import { releaseLock } from "@/services/lockCoordinatorService";

describe("releaseLock", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects an invalid status transition when the lease is already released", async () => {
    // This test matters because state-transition bugs often look like harmless double submits,
    // but they can hide duplicate release events and inconsistent scope-holder cleanup.
    findLeaseByIdMock.mockResolvedValue({
      id: "lock-1",
      scopeId: "scope-1",
      ownerUserId: "user-viewer",
      mode: "PESSIMISTIC",
      status: "RELEASED",
      expiresAt: new Date(Date.now() + 30_000)
    });

    await expect(
      releaseLock(
        {
          user: {
            userId: "user-viewer",
            name: "Vera Viewer",
            role: "VIEWER"
          }
        },
        "lock-1",
        {}
      )
    ).rejects.toMatchObject({
      status: 409,
      code: "LOCK_NOT_ACTIVE"
    });
  });
});
