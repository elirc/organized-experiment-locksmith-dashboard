/**
 * What this file does:
 * Releases an existing active lease.
 * What calls it:
 * `src/hooks/useLockDashboard.ts` from the lock table actions.
 * What it calls:
 * `src/lib/auth/session.ts`, `src/lib/auth/permissions.ts`, `src/lib/validation/lockSchemas.ts`, and `src/services/lockCoordinatorService.ts`.
 * One thing a junior engineer would likely get wrong:
 * Clearing the visible scope holder without checking whether the caller actually owns the lease.
 */

import { NextRequest } from "next/server";

import { assertPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session";
import { jsonOk, toErrorResponse } from "@/lib/http/responses";
import { releaseLockSchema } from "@/lib/validation/lockSchemas";
import { releaseLock } from "@/services/lockCoordinatorService";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ lockId: string }> }
) {
  try {
    const session = await requireSession(request);
    assertPermission(session, "locks:manage");

    const body = releaseLockSchema.parse(await request.json());
    const { lockId } = await context.params;
    const result = await releaseLock(session, lockId, body);

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error);
  }
}
