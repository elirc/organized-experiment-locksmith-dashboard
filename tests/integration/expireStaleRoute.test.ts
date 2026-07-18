import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/locks/expire-stale/route";

const requireSessionMock = vi.fn();
const expireStaleLocksMock = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  requireSession: requireSessionMock
}));

vi.mock("@/services/lockCoordinatorService", () => ({
  expireStaleLocks: expireStaleLocksMock
}));

describe("POST /api/locks/expire-stale", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects a viewer calling the stale-lock sweeper", async () => {
    // This test matters because operational cleanup endpoints are easy to leave under-protected,
    // and that can let low-privilege users mutate coordination state in production.
    requireSessionMock.mockResolvedValue({
      user: {
        userId: "user-viewer",
        name: "Vera Viewer",
        role: "VIEWER"
      }
    });

    const response = await POST(new NextRequest("http://localhost/api/locks/expire-stale", { method: "POST" }));
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.error.code).toBe("FORBIDDEN");
    expect(expireStaleLocksMock).not.toHaveBeenCalled();
  });
});
