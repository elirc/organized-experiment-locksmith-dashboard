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

## src/lib/auth/session.ts (added)
- What it does: Resolves the demo user from header, cookie, env var, or the `"user-admin"` default (`src/lib/auth/session.ts:19-35`), and throws 401 only for unknown ids (`:37-45`).
- What calls it: every route under `src/app/api/locks/**` and `src/app/api/simulations/run/route.ts` via `requireSession()`; `src/app/api/session/route.ts` via `getSessionFromRequest()`.
- What it calls: `next/headers` `cookies()`, `src/data/demoUsers.ts`.
- What would break or become insecure if this file were wrong: every permission decision downstream. As written, the fallback identity is the most privileged one.
- What a junior engineer would likely miswrite here: Defaulting to a privileged user "for convenience" — which is what this file does.

## Verified risk per file

The "what would break" lines above are hypothetical regressions. This table records what is already true of the current code.

| File | Already-present issue | Evidence | Severity in a lab / in production |
| --- | --- | --- | --- |
| `prisma/schema.prisma` | No migrations, no seed; `User` rows required by foreign keys are never created by the app | `:57-65`, `:112`, `:133`; `prisma/` contains only this file | blocks first run / n.a. |
| `prisma/schema.prisma` | `User.role` exists but is never read; roles come from `src/data/demoUsers.ts` | `:60`; `src/lib/auth/session.ts:28` | low / medium (two sources of truth) |
| `src/lib/auth/permissions.ts` | Operators may renew/release any lease; viewers may acquire | `:25`, `:43` | intended / high for a lock service |
| `src/lib/auth/session.ts` | Anonymous request = ADMIN | `:19`, `:26` | demo / critical if copied |
| `src/repositories/lockScopeRepository.ts` | `assignActiveHolder()` hard-codes `PESSIMISTIC`; `getScopeByKey()` unused | `:107`, `:150-159` | low |
| `src/repositories/lockLeaseRepository.ts` | `markLeaseExpired()` sets `releasedAt`; token generated but never verified anywhere | `:81`, `:43` | low / high (no fencing) |
| `src/services/lockCoordinatorService.ts` | Takeover leaves old lease `ACTIVE`; pessimistic `grantedVersion` not incremented; optimistic winners not holders; release ignores expiry; renew re-check uses pre-transaction `now` | `:159-165`, `:268`, `:167-258`, `:364-408`, `:317`/`:332` | medium / high |
| `src/services/dashboardService.ts` | Viewer can see current holder id/expiry of scopes she once touched; every visible lease's token is serialised | `:41-50`, `:53` | low / medium |
| `src/services/simulationService.ts` | Acts as demo users including the viewer; optimistic winners never released | `:62`, `:82` | low |
| `src/hooks/useLockDashboard.ts` | Correct invalidation; 5 s polling re-reads but never expires anything | `:39` | — |
| `src/components/dashboard/DashboardShell.tsx` | Conflict outcomes (HTTP 200) shown as warnings correctly | `:116-128` | — |

## If you only have ten minutes

Read `src/services/lockCoordinatorService.ts:76-302` (acquire — note where the row lock is taken and which branch skips `assignActiveHolder`), then `src/lib/auth/permissions.ts:40-45` (who may release), then `src/services/lockCoordinatorService.ts:410-460` (the sweep, the best-built piece). That covers every coordination decision and the two biggest gaps.
