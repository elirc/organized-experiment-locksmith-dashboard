/**
 * What this file does:
 * Defines the shared TypeScript contract for lock modes, statuses, API shapes, and demo-session types.
 * What calls it:
 * Validation schemas, services, repositories, API routes, and dashboard hooks import these types.
 * What it calls:
 * Nothing; this is the shared boundary contract.
 * One thing a junior engineer would likely get wrong:
 * Importing generated ORM enums everywhere, which couples the whole app to the database client and makes tests harder.
 */

export const userRoles = ["ADMIN", "OPERATOR", "VIEWER"] as const;
export const scopeTypes = ["RESOURCE", "USER", "JOB"] as const;
export const lockModes = ["PESSIMISTIC", "OPTIMISTIC"] as const;
export const lockStatuses = ["ACTIVE", "RELEASED", "EXPIRED", "FAILED"] as const;
export const fallbackStrategies = [
  "RETURN_CONFLICT",
  "QUEUE_RETRY",
  "READ_ONLY_SNAPSHOT"
] as const;
export const lockEventTypes = [
  "ACQUIRE_REQUESTED",
  "ACQUIRED",
  "ACQUIRE_REJECTED",
  "RENEWED",
  "RELEASED",
  "EXPIRED",
  "FALLBACK_TRIGGERED",
  "SIMULATION_RECORDED"
] as const;

export type UserRole = (typeof userRoles)[number];
export type ScopeType = (typeof scopeTypes)[number];
export type LockMode = (typeof lockModes)[number];
export type LockStatus = (typeof lockStatuses)[number];
export type FallbackStrategy = (typeof fallbackStrategies)[number];
export type LockEventType = (typeof lockEventTypes)[number];

export type SessionUser = {
  userId: string;
  name: string;
  role: UserRole;
};

export type Session = {
  user: SessionUser;
};

export type LockFallbackResult = {
  strategy: FallbackStrategy;
  retryAfterSeconds?: number;
  message: string;
};

export type LockAcquireOutcome = {
  ok: boolean;
  lockId?: string;
  token?: string;
  status: "ACQUIRED" | "CONFLICT" | "FAILED";
  mode: LockMode;
  scopeType: ScopeType;
  scopeKey: string;
  expiresAt?: string;
  grantedVersion?: number;
  fallback?: LockFallbackResult;
  conflictReason?: string;
};

export type DashboardSnapshot = {
  session: SessionUser;
  scopes: Array<{
    id: string;
    scopeType: ScopeType;
    scopeKey: string;
    displayName: string;
    version: number;
    activeMode: LockMode | null;
    activeOwnerUserId: string | null;
    activeLeaseExpiresAt: string | null;
  }>;
  locks: Array<{
    id: string;
    token: string;
    scopeType: ScopeType;
    scopeKey: string;
    displayName: string;
    ownerUserId: string;
    ownerName: string;
    mode: LockMode;
    status: LockStatus;
    expiresAt: string;
    fallbackStrategy: FallbackStrategy;
    grantedVersion: number | null;
    acquiredAt: string;
    renewedAt: string | null;
  }>;
  events: Array<{
    id: string;
    eventType: LockEventType;
    message: string;
    createdAt: string;
    actorName: string | null;
  }>;
  simulations: Array<{
    id: string;
    mode: LockMode;
    actorCount: number;
    successCount: number;
    failureCount: number;
    startedAt: string;
    finishedAt: string | null;
  }>;
};
