/**
 * What this file does:
 * Resolves the current demo session from a request header or cookie.
 * What calls it:
 * API routes call `requireSession`, and `src/services/dashboardService.ts` uses it indirectly through routes.
 * What it calls:
 * `src/data/demoUsers.ts` and `src/lib/http/apiError.ts`.
 * One thing a junior engineer would likely get wrong:
 * Trusting arbitrary user data from the client instead of mapping a stable user id to a known server-side role.
 */

import { cookies } from "next/headers";
import { NextRequest } from "next/server";

import { demoUserMap } from "@/data/demoUsers";
import { ApiError } from "@/lib/http/apiError";
import { Session } from "@/types/lock";

const DEFAULT_DEMO_USER_ID = process.env.DEMO_SESSION_USER_ID ?? "user-admin";

export async function getSessionFromRequest(request: NextRequest): Promise<Session | null> {
  const cookieStore = await cookies();
  const userId =
    request.headers.get("x-demo-user-id") ??
    cookieStore.get("demo-user-id")?.value ??
    DEFAULT_DEMO_USER_ID;
  // SENIOR NOTE: the request only carries a user id; role resolution stays server-side so the client cannot self-assign privileges.
  const user = demoUserMap.get(userId);

  if (!user) {
    return null;
  }

  return { user };
}

export async function requireSession(request: NextRequest): Promise<Session> {
  const session = await getSessionFromRequest(request);

  if (!session) {
    throw new ApiError(401, "UNAUTHENTICATED", "A demo session is required for this endpoint.");
  }

  return session;
}
