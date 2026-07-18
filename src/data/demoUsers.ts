/**
 * What this file does:
 * Defines the demo users that power the learning-oriented session model.
 * What calls it:
 * `src/lib/auth/session.ts` and `src/services/simulationService.ts`.
 * What it calls:
 * `src/types/lock.ts` for the shared role type.
 * One thing a junior engineer would likely get wrong:
 * Hard-coding role names in multiple places, which makes permission behavior drift over time.
 */

import { SessionUser } from "@/types/lock";

export const demoUsers: SessionUser[] = [
  {
    userId: "user-admin",
    name: "Ada Admin",
    role: "ADMIN"
  },
  {
    userId: "user-operator",
    name: "Omar Operator",
    role: "OPERATOR"
  },
  {
    userId: "user-viewer",
    name: "Vera Viewer",
    role: "VIEWER"
  }
];

export const demoUserMap = new Map(demoUsers.map((user) => [user.userId, user]));
