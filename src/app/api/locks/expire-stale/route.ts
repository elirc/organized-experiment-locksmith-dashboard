/**
 * What this file does:
 * Runs the stale-lock sweeper to expire leases whose TTL elapsed.
 * What calls it:
 * `src/hooks/useLockDashboard.ts` through the dashboard maintenance controls.
 * What it calls:
 * `src/lib/auth/session.ts`, `src/lib/auth/permissions.ts`, and `src/services/lockCoordinatorService.ts`.
 * One thing a junior engineer would likely get wrong:
 * Exposing an operational endpoint without explicit admin authorization.
 */

import { NextRequest } from "next/server";

import { assertPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session";
import { jsonOk, toErrorResponse } from "@/lib/http/responses";
import { expireStaleLocks } from "@/services/lockCoordinatorService";

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(request);
    assertPermission(session, "locks:expire");

    const result = await expireStaleLocks(session);
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error);
  }
}
