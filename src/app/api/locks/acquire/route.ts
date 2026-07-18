/**
 * What this file does:
 * Handles lock acquisition requests for both pessimistic and optimistic modes.
 * What calls it:
 * `src/hooks/useLockDashboard.ts` via the acquire form.
 * What it calls:
 * `src/lib/auth/session.ts`, `src/lib/auth/permissions.ts`, `src/lib/validation/lockSchemas.ts`, and `src/services/lockCoordinatorService.ts`.
 * One thing a junior engineer would likely get wrong:
 * Parsing JSON without a schema and letting mode-specific requirements drift out of sync with the service logic.
 */

import { NextRequest } from "next/server";

import { assertPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session";
import { jsonOk, toErrorResponse } from "@/lib/http/responses";
import { acquireLockSchema } from "@/lib/validation/lockSchemas";
import { acquireLock } from "@/services/lockCoordinatorService";

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(request);
    assertPermission(session, "locks:manage");

    const body = acquireLockSchema.parse(await request.json());
    const result = await acquireLock(session, body);

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error);
  }
}
