import { beforeEach, describe, expect, it, vi } from "vitest";

const listVisibleLocksMock = vi.fn();
const listRecentEventsMock = vi.fn();
const listScopesMock = vi.fn();
const listRecentSimulationRunsMock = vi.fn();

vi.mock("@/repositories/lockLeaseRepository", () => ({
  listVisibleLocks: listVisibleLocksMock,
  listRecentEvents: listRecentEventsMock
}));

vi.mock("@/repositories/lockScopeRepository", () => ({
  listScopes: listScopesMock
}));

vi.mock("@/repositories/simulationRunRepository", () => ({
  listRecentSimulationRuns: listRecentSimulationRunsMock
}));

import { getDashboardSnapshot } from "@/services/dashboardService";

describe("getDashboardSnapshot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listScopesMock.mockResolvedValue([]);
    listVisibleLocksMock.mockResolvedValue([]);
    listRecentEventsMock.mockResolvedValue([]);
    listRecentSimulationRunsMock.mockResolvedValue([]);
  });

  it("filters lock visibility to the current viewer's ownership boundary", async () => {
    // This test matters because missing ownership filters are a classic data-leak bug:
    // the UI may look correct while the backend quietly returns another user's rows.
    await getDashboardSnapshot(
      {
        user: {
          userId: "user-viewer",
          name: "Vera Viewer",
          role: "VIEWER"
        }
      },
      {
        includeHistory: true,
        limit: 25
      }
    );

    expect(listVisibleLocksMock).toHaveBeenCalledWith({
      includeHistory: true,
      limit: 25,
      ownerUserId: "user-viewer"
    });
    expect(listScopesMock).toHaveBeenCalledWith(25, "user-viewer");
    expect(listRecentSimulationRunsMock).toHaveBeenCalledWith(10, "user-viewer");
  });
});
