# Concepts Demonstrated

## Service layer
Where to look: `src/services/lockCoordinatorService.ts` - `acquireLock()`, `renewLock()`, `releaseLock()`, and `expireStaleLocks()` own the business rules instead of the route handlers.
Also see: `src/app/api/locks/acquire/route.ts` for the thin route that delegates into the service.
Risk if wrong: Business rules get duplicated across handlers and drift under maintenance.

## Repository pattern
Where to look: `src/repositories/lockScopeRepository.ts` - `lockScopeRow()` and `assignActiveHolder()` isolate data access and row-locking details.
Also see: `src/repositories/lockLeaseRepository.ts` for lease and audit persistence.
Risk if wrong: Transaction and query details leak into services and become harder to review for race conditions.

## Zod validation boundary
Where to look: `src/lib/validation/lockSchemas.ts` - `acquireLockSchema` and `renewLockSchema` reject malformed lock requests before business logic runs.
Also see: `src/lib/validation/simulationSchemas.ts` for bounded concurrency simulation inputs.
Risk if wrong: Invalid mode/version combinations reach the service layer and create inconsistent state transitions.

## Auth/session flow
Where to look: `src/lib/auth/session.ts` - `getSessionFromRequest()` and `requireSession()` map the request to a server-trusted identity.
Also see: `src/app/api/session/route.ts` for the cookie-based demo session switch.
Risk if wrong: The client could impersonate other roles or operate without a real identity boundary.

## Role-based access control
Where to look: `src/lib/auth/permissions.ts` - `assertPermission()` and `assertCanManageLease()` separate broad role rules from per-record ownership rules.
Also see: `src/app/api/locks/expire-stale/route.ts` for an admin-only operational endpoint.
Risk if wrong: Low-privilege users could mutate shared coordination state or view another user's lock history.

## Pessimistic locking
Where to look: `src/services/lockCoordinatorService.ts` - the pessimistic branch inside `acquireLock()` writes a lease row and then calls `assignActiveHolder()`.
Also see: `src/repositories/lockScopeRepository.ts` - `lockScopeRow()` uses `FOR UPDATE` to serialize access.
Risk if wrong: Two services can both think they hold the same exclusive lease.

## Optimistic concurrency control
Where to look: `src/services/lockCoordinatorService.ts` - the optimistic branch inside `acquireLock()` compares `lockedScope.version` to `expectedVersion`, then calls `incrementScopeVersion()`.
Also see: `src/lib/validation/lockSchemas.ts` for the `expectedVersion` requirement.
Risk if wrong: Write conflicts become lost updates instead of safe rejections.

## State transitions
Where to look: `src/services/lockCoordinatorService.ts` - `renewLock()` and `releaseLock()` both reject non-`ACTIVE` leases.
Also see: `tests/unit/lockCoordinatorService.test.ts` for the invalid release transition check.
Risk if wrong: Double releases, renewals of stale rows, and silent corruption of audit history.

## Audit logging
Where to look: `src/repositories/lockLeaseRepository.ts` - `createAuditEvent()` appends readable events for success, rejection, renewal, release, expiry, and simulations.
Also see: `src/components/dashboard/EventFeed.tsx` for how those events surface operationally.
Risk if wrong: Race-condition debugging becomes guesswork because failed attempts and fallback behavior disappear.

## Background-job style workflow
Where to look: `src/services/simulationService.ts` - `runSimulation()` fans out actor work with `Promise.all()` and persists a `SimulationRun`.
Also see: `src/services/lockCoordinatorService.ts` - `expireStaleLocks()` is an operational sweep that behaves like a scheduled cleanup job.
Risk if wrong: Async workflows bypass the real coordination logic and teach the wrong production behavior.

## Ownership-based data isolation
Where to look: `src/services/dashboardService.ts` - `getDashboardSnapshot()` computes `ownerFilter` and passes it into repository queries.
Also see: `src/repositories/lockLeaseRepository.ts` - `listVisibleLocks()` and `listRecentEvents()`, plus `src/repositories/simulationRunRepository.ts` - `listRecentSimulationRuns()`.
Risk if wrong: A viewer session can receive another user's lock rows even if the UI later hides them.

## Multi-tenancy not included
Where to look: `docs/architecture/auth-and-permissions.md` - "Multi-tenancy note" explains how tenant scoping would be added later.
Also see: `src/services/dashboardService.ts` and `src/repositories/**` for the places where future tenant filters would live.
Risk if wrong: A later tenant migration would bolt filters into the UI instead of the server-side data boundary.
