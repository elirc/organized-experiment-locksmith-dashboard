/**
 * What this file does:
 * Validates demo-session switching requests.
 * What calls it:
 * `src/app/api/session/route.ts`.
 * What it calls:
 * Shared demo role data indirectly through route-level checks.
 * One thing a junior engineer would likely get wrong:
 * Letting the client post arbitrary role names instead of validating a stable user id.
 */

import { z } from "zod";

export const switchSessionSchema = z.object({
  userId: z.string().trim().min(3).max(64)
});
