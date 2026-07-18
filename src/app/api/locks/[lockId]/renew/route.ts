/**
 * What this file does:
 * Renews an existing lease by extending its TTL.
 * What calls it:
 * `src/hooks/useLockDashboard.ts` from the lock table actions.
 * What it calls:
 * `src/lib/auth/session.ts`, `src/lib/auth/permissions.ts`, `src/lib/validation/lockSchemas.ts`, and `src/services/lockCoordinatorService.ts`.
 * One thing a junior engineer would likely get wrong:
 * Allowing renewals on expired or released locks, which hides state-transition bugs.
 */

import { NextRequest } from "next/server";

import { assertPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session";
import { jsonOk, toErrorResponse } from "@/lib/http/responses";
import { renewLockSchema } from "@/lib/validation/lockSchemas";
import { renewLock } from "@/services/lockCoordinatorService";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ lockId: string }> }
) {
  try {
    const session = await requireSession(request);
    assertPermission(session, "locks:manage");

    const body = renewLockSchema.parse(await request.json());
    const { lockId } = await context.params;
    const result = await renewLock(session, lockId, body);

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error);
  }
}
