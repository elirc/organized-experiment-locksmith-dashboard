/**
 * What this file does:
 * Encodes role-based authorization decisions for lock management, viewing, and operational actions.
 * What calls it:
 * API routes and `src/services/lockCoordinatorService.ts`.
 * What it calls:
 * `src/lib/http/apiError.ts`.
 * One thing a junior engineer would likely get wrong:
 * Scattering `if (role === ...)` checks across handlers instead of keeping them reviewable in one file.
 */

import { ApiError } from "@/lib/http/apiError";
import { Session, UserRole } from "@/types/lock";

type PermissionAction =
  | "locks:view"
  | "locks:view:all"
  | "locks:manage"
  | "locks:expire"
  | "simulations:run";

const actionToRoles: Record<PermissionAction, UserRole[]> = {
  "locks:view": ["ADMIN", "OPERATOR", "VIEWER"],
  "locks:view:all": ["ADMIN", "OPERATOR"],
  "locks:manage": ["ADMIN", "OPERATOR", "VIEWER"],
  "locks:expire": ["ADMIN"],
  "simulations:run": ["ADMIN", "OPERATOR"]
};

export function assertPermission(session: Session, action: PermissionAction) {
  if (!actionToRoles[action].includes(session.user.role)) {
    throw new ApiError(403, "FORBIDDEN", `Role ${session.user.role} cannot perform ${action}.`);
  }
}

export function canViewAllLocks(session: Session) {
  return actionToRoles["locks:view:all"].includes(session.user.role);
}

export function assertCanManageLease(session: Session, ownerUserId: string) {
  // We allow self-service management for viewers, but broad operational control stays with admins/operators.
  // SENIOR NOTE: ownership checks belong on the server because hiding buttons in React does not stop direct API calls.
  if (session.user.role === "VIEWER" && session.user.userId !== ownerUserId) {
    throw new ApiError(403, "FORBIDDEN", "Viewers can only manage their own locks.");
  }
}
