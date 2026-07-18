# Auth And Permissions

## Session flow

Session resolution starts in `src/lib/auth/session.ts` - `getSessionFromRequest()`. That function reads `x-demo-user-id`, then the `demo-user-id` cookie, then falls back to `DEMO_SESSION_USER_ID`. The important security boundary is that the request only supplies a user id; the role comes from `src/data/demoUsers.ts`, not from client-provided JSON.

Routes that require authentication call `src/lib/auth/session.ts` - `requireSession()`. Examples:

- `src/app/api/locks/route.ts` calls `requireSession()` before reading dashboard data.
- `src/app/api/locks/acquire/route.ts` calls `requireSession()` before parsing the acquire body.
- `src/app/api/simulations/run/route.ts` calls `requireSession()` before allowing a simulation run.

## Role enforcement

RBAC rules are centralized in `src/lib/auth/permissions.ts`.

- `assertPermission(session, "locks:view")` is used in `src/app/api/locks/route.ts`.
- `assertPermission(session, "locks:manage")` is used in `src/app/api/locks/acquire/route.ts`, `src/app/api/locks/[lockId]/renew/route.ts`, and `src/app/api/locks/[lockId]/release/route.ts`.
- `assertPermission(session, "locks:expire")` is used in `src/app/api/locks/expire-stale/route.ts`.
- `assertPermission(session, "simulations:run")` is used in `src/app/api/simulations/run/route.ts` and again inside `src/services/simulationService.ts` so the service can defend itself even if another caller reuses it later.

## Ownership checks

Role checks alone are not enough for lock mutation. `src/lib/auth/permissions.ts` - `assertCanManageLease()` adds per-record ownership rules:

- Admins and operators can manage any lease.
- Viewers can only manage their own lease rows.

That ownership check runs inside `src/services/lockCoordinatorService.ts` in both `renewLock()` and `releaseLock()`, after the lease is loaded from `src/repositories/lockLeaseRepository.ts` - `findLeaseById()`. This placement matters because the service has the actual owner id available; the React UI is not trusted to enforce ownership.

## Data visibility

The project does not include multi-tenancy, but it still has an ownership-based visibility boundary. `src/services/dashboardService.ts` - `getDashboardSnapshot()` computes `ownerFilter` using `canViewAllLocks(session)`. It then passes that filter into `src/repositories/lockScopeRepository.ts` - `listScopes()`, `src/repositories/lockLeaseRepository.ts` - `listVisibleLocks()` and `listRecentEvents()`, plus `src/repositories/simulationRunRepository.ts` - `listRecentSimulationRuns()`. A viewer therefore only receives their own rows from the database query itself.

## Demo session switching

`src/app/api/session/route.ts` exposes `GET` for reading the current session and `POST` for switching demo users. `POST` validates the request with `src/lib/validation/sessionSchemas.ts` - `switchSessionSchema` and verifies the user id against `src/data/demoUsers.ts` before setting the cookie.

## Multi-tenancy note

Multi-tenancy is not included in this project because the core teaching goal is coordination, not org isolation. To add it later:

- Add `tenantId` to `User`, `LockScope`, `LockLease`, `LockAuditEvent`, and `SimulationRun` in `prisma/schema.prisma`.
- Extend `src/lib/auth/session.ts` so the session carries the active tenant.
- Update `src/services/dashboardService.ts` and all repository queries in `src/repositories/**` to include `tenantId` filters.
- Keep the tenant filter in repositories and services, not only in React components or request query strings.
