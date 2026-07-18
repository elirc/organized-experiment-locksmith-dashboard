/**
 * What this file does:
 * Starts a contention simulation and returns the per-actor outcome summary.
 * What calls it:
 * `src/hooks/useLockDashboard.ts` via the simulation panel.
 * What it calls:
 * `src/lib/auth/session.ts`, `src/lib/auth/permissions.ts`, `src/lib/validation/simulationSchemas.ts`, and `src/services/simulationService.ts`.
 * One thing a junior engineer would likely get wrong:
 * Treating simulation as a frontend-only toy instead of executing the same service code paths as real lock requests.
 */

import { NextRequest } from "next/server";

import { assertPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session";
import { jsonOk, toErrorResponse } from "@/lib/http/responses";
import { runSimulationSchema } from "@/lib/validation/simulationSchemas";
import { runSimulation } from "@/services/simulationService";

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(request);
    assertPermission(session, "simulations:run");

    const body = runSimulationSchema.parse(await request.json());
    const result = await runSimulation(session, body);

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error);
  }
}
