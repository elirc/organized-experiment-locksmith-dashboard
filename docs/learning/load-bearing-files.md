# Load-Bearing Files

## prisma/schema.prisma
- What it does: Defines the durable data model for scopes, leases, audit events, simulations, and users.
- What calls it: `src/lib/db/prisma.ts` creates the client generated from this schema.
- What it calls: Nothing directly; repositories depend on its generated client contract.
- What would break or become insecure if this file were wrong: Missing scope uniqueness or missing owner fields would undermine concurrency correctness and access control.
- What a junior engineer would likely miswrite here: Trying to model active lock state only on `LockLease` and losing the atomic scope-holder view.

## src/lib/auth/permissions.ts
- What it does: Centralizes RBAC and per-lease ownership checks.
- What calls it: `src/app/api/locks/route.ts`, `src/app/api/locks/acquire/route.ts`, `src/app/api/locks/expire-stale/route.ts`, `src/app/api/simulations/run/route.ts`, and `src/services/lockCoordinatorService.ts`.
- What it calls: `src/lib/http/apiError.ts`.
- What would break or become insecure if this file were wrong: Viewers could mutate other users' locks or access operational endpoints.
- What a junior engineer would likely miswrite here: Putting ownership checks only in React and forgetting that API clients can bypass the UI.

## src/repositories/lockScopeRepository.ts
- What it does: Owns scope-row persistence and the `FOR UPDATE` lock used for atomic coordination.
- What calls it: `src/services/lockCoordinatorService.ts` and `src/services/simulationService.ts`.
- What it calls: `src/lib/db/prisma.ts`.
- What would break or become insecure if this file were wrong: Two concurrent requests could both believe they acquired the same pessimistic lease.
- What a junior engineer would likely miswrite here: Reading the row outside the transaction lock, then updating it later.

## src/repositories/lockLeaseRepository.ts
- What it does: Persists lease rows, audit events, and role-aware dashboard queries.
- What calls it: `src/services/lockCoordinatorService.ts` and `src/services/dashboardService.ts`.
- What it calls: `src/lib/db/prisma.ts`.
- What would break or become insecure if this file were wrong: Audit history would become incomplete, or viewers could receive another user's lock rows.
- What a junior engineer would likely miswrite here: Filtering visibility after the query instead of in the `where` clause.

## src/services/lockCoordinatorService.ts
- What it does: Implements acquisition, renewal, release, fallback, and stale expiry.
- What calls it: Lock routes in `src/app/api/locks/**` and `src/services/simulationService.ts`.
- What it calls: `src/repositories/lockScopeRepository.ts`, `src/repositories/lockLeaseRepository.ts`, and `src/lib/auth/permissions.ts`.
- What would break or become insecure if this file were wrong: Lock state transitions could become inconsistent, or ownership checks could be skipped during release and renew.
- What a junior engineer would likely miswrite here: Treating lock rows as the lock algorithm instead of preserving invariants across scope, lease, and audit state together.

## src/services/dashboardService.ts
- What it does: Builds the dashboard read model with role-aware visibility rules.
- What calls it: `src/app/api/locks/route.ts`.
- What it calls: `src/repositories/lockScopeRepository.ts`, `src/repositories/lockLeaseRepository.ts`, and `src/repositories/simulationRunRepository.ts`.
- What would break or become insecure if this file were wrong: The dashboard could leak another user's lock history even if the tables look harmless.
- What a junior engineer would likely miswrite here: Returning raw repository rows without a dedicated response shape.

## src/services/simulationService.ts
- What it does: Runs concurrent contention experiments and records the summary.
- What calls it: `src/app/api/simulations/run/route.ts`.
- What it calls: `src/services/lockCoordinatorService.ts`, `src/repositories/simulationRunRepository.ts`, and `src/repositories/lockLeaseRepository.ts`.
- What would break or become insecure if this file were wrong: The simulation would teach the wrong concurrency semantics or bypass real permission checks.
- What a junior engineer would likely miswrite here: Implementing a fake simulation that never touches the real lock service.

## src/hooks/useLockDashboard.ts
- What it does: Keeps browser-side fetching and mutation invalidation coherent.
- What calls it: `src/components/dashboard/DashboardShell.tsx`.
- What it calls: `src/lib/http/client.ts` and React Query.
- What would break or become insecure if this file were wrong: The dashboard would show stale coordination state, which makes debugging backend behavior much harder.
- What a junior engineer would likely miswrite here: Using slightly different query keys for read and invalidation paths.

## src/components/dashboard/DashboardShell.tsx
- What it does: Connects the operational UI to real endpoints and exposes the main user flows.
- What calls it: `src/app/dashboard/page.tsx`.
- What it calls: `src/hooks/useLockDashboard.ts` and the dashboard presentational components.
- What would break or become insecure if this file were wrong: Operators could misread system state or believe a failed mutation succeeded.
- What a junior engineer would likely miswrite here: Putting business decisions in the component instead of delegating to APIs and services.
