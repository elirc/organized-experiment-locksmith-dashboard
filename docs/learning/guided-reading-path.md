# Guided Reading Path

## Step 1 - prisma/schema.prisma
**Why read this:** The schema tells you what the system believes is durable and important.
**What to look for:** `LockScope.version`, `LockScope.activeLeaseId`, and the way `LockLease` records both successful and failed attempts.
**What to trace:** This file is consumed by `src/lib/db/prisma.ts`, then queried through `src/repositories/lockScopeRepository.ts` and `src/repositories/lockLeaseRepository.ts`.
**What a junior would likely miss:** The separate scope row is not duplication; it is what makes atomic holder cleanup and optimistic versioning readable.

## Step 2 - src/types/lock.ts
**Why read this:** This is the shared contract the rest of the app relies on.
**What to look for:** The string-literal enums and the `DashboardSnapshot` shape.
**What to trace:** This file is imported by `src/lib/validation/lockSchemas.ts`, `src/services/dashboardService.ts`, and `src/hooks/useLockDashboard.ts`.
**What a junior would likely miss:** Keeping these types ORM-agnostic makes tests and UI code less coupled to Prisma.

## Step 3 - src/lib/auth/session.ts
**Why read this:** Every protected request passes through this boundary.
**What to look for:** `getSessionFromRequest()` and the server-side user-id-to-role lookup.
**What to trace:** Called by `src/app/api/locks/route.ts`, `src/app/api/locks/acquire/route.ts`, and `src/app/api/simulations/run/route.ts`; reads from `src/data/demoUsers.ts`.
**What a junior would likely miss:** If the client could post its own role here, every downstream permission check would become meaningless.

## Step 4 - src/lib/auth/permissions.ts
**Why read this:** This file defines who can see, mutate, and operate on lock state.
**What to look for:** `assertPermission()`, `canViewAllLocks()`, and `assertCanManageLease()`.
**What to trace:** Called by API routes in `src/app/api/**` and by `src/services/lockCoordinatorService.ts`.
**What a junior would likely miss:** Route-level role checks and service-level ownership checks solve different security problems.

## Step 5 - src/lib/validation/lockSchemas.ts
**Why read this:** This is the request-shape boundary for the lock APIs.
**What to look for:** `acquireLockSchema` and the `superRefine()` that forces `expectedVersion` for optimistic mode.
**What to trace:** Parsed in `src/app/api/locks/acquire/route.ts`, `src/app/api/locks/route.ts`, `src/app/api/locks/[lockId]/renew/route.ts`, and `src/app/api/locks/[lockId]/release/route.ts`.
**What a junior would likely miss:** Query-string booleans need special handling; `"false"` is still truthy in plain JavaScript coercion.

## Step 6 - src/repositories/lockScopeRepository.ts
**Why read this:** This is where the app turns database state into a concurrency primitive.
**What to look for:** `lockScopeRow()` and the raw `FOR UPDATE` query.
**What to trace:** Called by `src/services/lockCoordinatorService.ts` and `src/services/simulationService.ts`; uses `src/lib/db/prisma.ts`.
**What a junior would likely miss:** Reading then writing the scope without the row lock would reintroduce the race the whole project is trying to prevent.

## Step 7 - src/repositories/lockLeaseRepository.ts
**Why read this:** It shows how lease state and audit history are persisted separately from the scope row.
**What to look for:** `createLease()`, `createAuditEvent()`, and `listVisibleLocks()`.
**What to trace:** Called by `src/services/lockCoordinatorService.ts` and `src/services/dashboardService.ts`.
**What a junior would likely miss:** Visibility filtering belongs in the query, not only in the React table.

## Step 8 - src/services/lockCoordinatorService.ts
**Why read this:** This file owns the product rules.
**What to look for:** `acquireLock()`, `renewLock()`, `releaseLock()`, and `expireStaleLocks()`.
**What to trace:** Called by `src/app/api/locks/acquire/route.ts`, `src/app/api/locks/[lockId]/renew/route.ts`, `src/app/api/locks/[lockId]/release/route.ts`, `src/app/api/locks/expire-stale/route.ts`, and `src/services/simulationService.ts`; calls both lock repositories.
**What a junior would likely miss:** The important work is not creating a row; it is preserving the right invariants across retries, stale expiry, and ownership.

## Step 9 - src/services/dashboardService.ts
**Why read this:** It is the clearest example of role-aware read modeling.
**What to look for:** `getDashboardSnapshot()` and the `ownerFilter` decision.
**What to trace:** Called by `src/app/api/locks/route.ts`; calls `listScopes()`, `listVisibleLocks()`, `listRecentEvents()`, and `listRecentSimulationRuns()`.
**What a junior would likely miss:** A read path can still have security bugs even when it never mutates state.

## Step 10 - src/services/simulationService.ts
**Why read this:** It shows how to reuse the same service logic in an async workflow instead of building a fake demo path.
**What to look for:** `runSimulation()` and the `Promise.all()` contention fan-out.
**What to trace:** Called by `src/app/api/simulations/run/route.ts`; calls `acquireLock()` and `releaseLock()` from `src/services/lockCoordinatorService.ts`.
**What a junior would likely miss:** A sequential loop is not a concurrency simulation.

## Step 11 - src/hooks/useLockDashboard.ts
**Why read this:** It is the browser-side equivalent of a service boundary.
**What to look for:** Stable query keys and post-mutation invalidation.
**What to trace:** Called by `src/components/dashboard/DashboardShell.tsx`; calls `/api/session`, `/api/locks`, `/api/locks/acquire`, and `/api/simulations/run` through `src/lib/http/client.ts`.
**What a junior would likely miss:** If query keys are inconsistent, the dashboard will show stale state after mutations and the bug will look like a backend issue.

## Step 12 - src/components/dashboard/DashboardShell.tsx
**Why read this:** It shows how the UI stays thin while still coordinating a realistic operations flow.
**What to look for:** Session switching, mutation error handling, and the way forms feed real API endpoints.
**What to trace:** Called by `src/app/dashboard/page.tsx`; calls hooks in `src/hooks/useLockDashboard.ts` and renders the presentational dashboard components.
**What a junior would likely miss:** A dashboard container should orchestrate flows, not own business rules.
