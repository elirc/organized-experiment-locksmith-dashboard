/**
 * What this file does:
 * Exposes the current demo session and allows the dashboard to switch users by setting a cookie.
 * What calls it:
 * `src/hooks/useLockDashboard.ts` and the session switcher UI.
 * What it calls:
 * `src/lib/auth/session.ts`, `src/lib/validation/sessionSchemas.ts`, and response helpers.
 * One thing a junior engineer would likely get wrong:
 * Trusting the posted user id without validating it against a known server-side user map.
 */

import { cookies } from "next/headers";
import { NextRequest } from "next/server";

import { demoUserMap } from "@/data/demoUsers";
import { getSessionFromRequest } from "@/lib/auth/session";
import { ApiError } from "@/lib/http/apiError";
import { jsonOk, toErrorResponse } from "@/lib/http/responses";
import { switchSessionSchema } from "@/lib/validation/sessionSchemas";

export async function GET(request: NextRequest) {
  try {
    const session = await getSessionFromRequest(request);

    if (!session) {
      throw new ApiError(401, "UNAUTHENTICATED", "Demo session not found.");
    }

    return jsonOk(session.user);
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = switchSessionSchema.parse(await request.json());
    const user = demoUserMap.get(body.userId);

    if (!user) {
      throw new ApiError(404, "USER_NOT_FOUND", "Unknown demo user.");
    }

    const cookieStore = await cookies();
    cookieStore.set("demo-user-id", user.userId, {
      httpOnly: false,
      sameSite: "lax",
      path: "/"
    });

    return jsonOk(user);
  } catch (error) {
    return toErrorResponse(error);
  }
}
