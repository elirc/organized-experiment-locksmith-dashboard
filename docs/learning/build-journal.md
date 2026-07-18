# Build Journal

## Stage 1 - Project summary
Built a learning-focused distributed locking system as a Next.js app with a dashboard, REST APIs, and a PostgreSQL/Prisma persistence model. The scope was intentionally backend-heavy: lock acquisition, renewal, release, stale expiry, fallback behavior, RBAC, and concurrency simulation.

## Stage 2 - Stack choice
Chose Next.js + React + TypeScript + Node.js + PostgreSQL + Prisma + Tailwind + Zod + React Query.
Decision note:
- Prisma over Drizzle because the project benefits from a highly readable relational schema and repository code, and the teaching goal is service/repository boundaries more than SQL-builder fluency.
- REST over tRPC because the main flows are operational endpoints (`/acquire`, `/renew`, `/release`, `/expire-stale`, `/run`) with clear HTTP semantics.

## Stage 3 - Domain model and schema
Built `prisma/schema.prisma` with `LockScope`, `LockLease`, `LockAuditEvent`, `SimulationRun`, and `User`.
Decision note:
- Options considered for concurrency state:
  - Lease rows only
  - Scope row only
  - Scope row plus lease history
- Chosen approach: scope row plus lease history.
- Why: `LockScope` cleanly stores the current pessimistic holder and optimistic version, while `LockLease` keeps lifecycle history and ownership.

## Stage 4 - Auth, permissions, and visibility
Built `src/lib/auth/session.ts` and `src/lib/auth/permissions.ts`, then used them from every protected route.
Decision note:
- Options considered:
  - Full auth library
  - Anonymous demo mode
  - Explicit demo session mapping with server-side role lookup
- Chosen approach: explicit demo session mapping.
- Why: the project requirement prohibited installs, and this still teaches the right server-side trust boundaries.

## Stage 5 - Validation and API boundaries
Built Zod schemas in `src/lib/validation/lockSchemas.ts`, `src/lib/validation/simulationSchemas.ts`, and `src/lib/validation/sessionSchemas.ts`, then wired REST routes in `src/app/api/**`.
Important correction:
- Replaced string-to-boolean coercion with explicit `"true" | "false"` parsing in `listLocksQuerySchema` because plain JS truthiness would treat `"false"` as truthy.

## Stage 6 - Core lock coordinator
Built `src/services/lockCoordinatorService.ts` plus repositories in `src/repositories/lockScopeRepository.ts` and `src/repositories/lockLeaseRepository.ts`.
Decision note:
- Options considered for pessimistic coordination:
  - App-level mutex logic in memory
  - Prisma-only read-then-write flow
  - Transaction plus raw `FOR UPDATE` on the scope row
- Chosen approach: transaction plus raw `FOR UPDATE`.
- Why: it is the clearest way to teach atomic coordination with PostgreSQL while still keeping most data access in Prisma.

## Stage 7 - Dashboard read model
Built `src/services/dashboardService.ts`, `src/hooks/useLockDashboard.ts`, and `src/components/dashboard/**`.
Decision note:
- Options considered:
  - Fetch raw lock rows directly in components
  - Dedicated dashboard read service
- Chosen approach: dedicated read service.
- Why: read paths also need explicit security and shaping logic, especially for viewer-only ownership filtering.

## Stage 8 - Concurrency simulation
Built `src/services/simulationService.ts` and `/api/simulations/run`.
Important correction:
- Changed optimistic simulation actors to share the same `expectedVersion` so the demo shows real compare-and-swap conflicts instead of accidental success-only behavior.

## Stage 9 - Tests
Added targeted tests for permission rejection, validation rejection, invalid state transition, and ownership-based visibility filtering in `tests/`.

## Stage 10 - Documentation
Finished architecture docs in `docs/architecture/` and learning docs in `docs/learning/`, all anchored to real file paths and function names.

## PR Slices

1. **Foundation and architecture contract**
   Purpose: establish the stack, app shell, and initial decisions before feature code landed.
   Novel files:
   - `package.json`
   - `src/components/AppProviders.tsx`
   - `src/app/layout.tsx`
   - `src/app/page.tsx`
   Reviewer focus:
   - In `src/components/AppProviders.tsx`, verify the `QueryClient` is created inside `useState()` and not on every render.
   - In `package.json`, verify the dependency list matches the stated architecture and does not drift into unused frameworks.
   Strong reviewer catch: a junior reviewer might approve an unstable query client and not notice that cache invalidation would silently fail later.

2. **Data model, auth boundary, and validation boundary**
   Purpose: define the durable schema and the server-side trust model before implementing workflows.
   Novel files:
   - `prisma/schema.prisma`
   - `src/lib/auth/session.ts`
   - `src/lib/auth/permissions.ts`
   - `src/lib/validation/lockSchemas.ts`
   - `src/lib/validation/simulationSchemas.ts`
   Reviewer focus:
   - In `prisma/schema.prisma`, verify `LockScope` has both `version` and `activeLeaseId`; that is the core coordination design.
   - In `src/lib/auth/session.ts`, verify role lookup happens server-side after user-id resolution.
   - In `src/lib/validation/lockSchemas.ts`, verify optimistic mode requires `expectedVersion` and the query boolean parsing is explicit.
   Strong reviewer catch: a junior reviewer might approve auth that trusts client-sent role data because the demo setup feels "internal only."

3. **Lock coordinator and repositories**
   Purpose: implement the real lock algorithm and persistence mechanics.
   Novel files:
   - `src/repositories/lockScopeRepository.ts`
   - `src/repositories/lockLeaseRepository.ts`
   - `src/services/lockCoordinatorService.ts`
   Reviewer focus:
   - In `src/repositories/lockScopeRepository.ts`, verify `lockScopeRow()` uses `FOR UPDATE`.
   - In `src/services/lockCoordinatorService.ts`, verify the conflict paths still create audit history and fallback responses.
   - In `src/services/lockCoordinatorService.ts`, inspect the renew/release paths around the transaction and scope-row synchronization.
   Strong reviewer catch: a junior reviewer might approve a correct-looking acquire path but miss that renew and stale sweep can race unless they synchronize on the same scope row.

4. **Operational APIs and dashboard**
   Purpose: expose the coordination system through real HTTP endpoints and an inspectable UI.
   Novel files:
   - `src/app/api/session/route.ts`
   - `src/app/api/locks/route.ts`
   - `src/app/api/locks/acquire/route.ts`
   - `src/app/api/locks/[lockId]/renew/route.ts`
   - `src/app/api/locks/[lockId]/release/route.ts`
   - `src/app/api/locks/expire-stale/route.ts`
   - `src/hooks/useLockDashboard.ts`
   - `src/components/dashboard/DashboardShell.tsx`
   Reviewer focus:
   - In `src/app/api/locks/acquire/route.ts`, verify the route delegates to validation and service layers instead of adding ad hoc business rules.
   - In `src/hooks/useLockDashboard.ts`, verify mutation success invalidates the same query keys used for reads.
   - In `src/components/dashboard/DashboardShell.tsx`, verify mutation failures surface explicit error messaging instead of silently failing.
   Strong reviewer catch: a junior reviewer might approve a dashboard that "looks right" while stale cache keys leave operators staring at old lock state.

5. **Simulation, tests, and docs**
   Purpose: add concurrency experiments, guardrail tests, and code-anchored learning docs.
   Novel files:
   - `src/services/simulationService.ts`
   - `tests/integration/expireStaleRoute.test.ts`
   - `tests/unit/lockSchemas.test.ts`
   - `tests/unit/lockCoordinatorService.test.ts`
   - `tests/unit/dashboardService.test.ts`
   - `docs/architecture/README.md`
   - `docs/architecture/request-lifecycle.md`
   - `docs/learning/flow-traces.md`
   - `docs/learning/concepts-demonstrated.md`
   Reviewer focus:
   - In `src/services/simulationService.ts`, verify optimistic actors share the same expected version so the simulation produces real conflicts.
   - In `tests/unit/dashboardService.test.ts`, verify the assertion checks server-side filtering inputs, not only rendered UI state.
   - In the docs, verify paths and function names match the code exactly.
   Strong reviewer catch: a junior reviewer might approve a simulation that always succeeds and accidentally teaches the wrong concurrency model.
