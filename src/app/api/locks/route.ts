/**
 * What this file does:
 * Returns the dashboard snapshot of scopes, locks, events, and simulation runs.
 * What calls it:
 * `src/hooks/useLockDashboard.ts`.
 * What it calls:
 * `src/lib/auth/session.ts`, `src/lib/auth/permissions.ts`, `src/lib/validation/lockSchemas.ts`, and `src/services/dashboardService.ts`.
 * One thing a junior engineer would likely get wrong:
 * Returning all lock rows directly from the database without role-based filtering in the service layer.
 */

import { NextRequest } from "next/server";

import { assertPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session";
import { jsonOk, toErrorResponse } from "@/lib/http/responses";
import { listLocksQuerySchema } from "@/lib/validation/lockSchemas";
import { getDashboardSnapshot } from "@/services/dashboardService";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(request);
    assertPermission(session, "locks:view");

    const query = listLocksQuerySchema.parse({
      includeHistory: request.nextUrl.searchParams.get("includeHistory") ?? undefined,
      limit: request.nextUrl.searchParams.get("limit") ?? undefined
    });

    const snapshot = await getDashboardSnapshot(session, query);
    return jsonOk(snapshot);
  } catch (error) {
    return toErrorResponse(error);
  }
}
