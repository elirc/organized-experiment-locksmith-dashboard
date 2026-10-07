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

## Verification pass: reviewer focus items checked against the code

Each reviewer-focus bullet above was checked against the current source. "Holds" means the cited lines support it; anything else carries the correction.

### Slice 1

| Reviewer focus | Verdict | Evidence |
| --- | --- | --- |
| `QueryClient` created inside `useState()` | Holds | `src/components/AppProviders.tsx:19-29` uses a lazy `useState` initializer; defaults are `staleTime: 5_000`, `refetchOnWindowFocus: false` (`:24-25`). The dashboard query overrides freshness with `refetchInterval: 5_000` (`src/hooks/useLockDashboard.ts:39`). |
| Dependencies match the architecture | Holds | `package.json:13-33`: Next 15, React 19, Prisma 6, Zod 3, React Query 5, Vitest 2. `@tanstack/react-query-devtools` is used (`src/components/AppProviders.tsx:15`, `:34`); `clsx` usage was not checked. |

### Slice 2

| Reviewer focus | Verdict | Evidence |
| --- | --- | --- |
| `LockScope` has both `version` and `activeLeaseId` | Holds | `prisma/schema.prisma:72`, `:74`. |
| Role lookup is server-side after user-id resolution | Holds for role; does not hold for identity | `src/lib/auth/session.ts:28` looks up the role from `src/data/demoUsers.ts`. But the user id itself defaults to `"user-admin"` when nothing is sent (`:19`, `:26`), and `POST /api/session` lets any caller pick any user (`src/app/api/session/route.ts:35-55`). |
| Optimistic mode requires `expectedVersion`; explicit query booleans | Holds | `src/lib/validation/lockSchemas.ts:38-46`; `:16-19` (`"true"`/`"false"` only, default `"true"`). |
| Trap: auth that trusts client-sent role data | Not present | Roles are never read from the request. The weaker point is the default identity. |

### Slice 3

| Reviewer focus | Verdict | Evidence |
| --- | --- | --- |
| `lockScopeRow()` uses `FOR UPDATE` | Holds | `src/repositories/lockScopeRepository.ts:74`. |
| Conflict paths still create audit history and fallback responses | Holds | `src/services/lockCoordinatorService.ts:110-156` and `:177-220` both create a `FAILED` lease, `ACQUIRE_REJECTED`, `FALLBACK_TRIGGERED`. |
| Renew/release synchronize with the scope row | Holds, with one window | Both call `lockScopeRow()` inside their transaction (`:323`, `:378`). Renew re-checks expiry with a `now` captured before the transaction (`:317`, `:332`). |
| Trap: renew and stale sweep can race | Mitigated | Sweep locks the same scope row and re-reads the lease (`:416-428`). Remaining gaps are elsewhere: release has no expiry check; takeover leaves the old lease `ACTIVE`; optimistic winners are not holders. |
| Not in the original focus list | — | `assertCanManageLease()` lets any operator manage any lease (`src/lib/auth/permissions.ts:43`); lease `token` is never checked; pessimistic `grantedVersion` is not monotonic (`:268`). |

### Slice 4

| Reviewer focus | Verdict | Evidence |
| --- | --- | --- |
| Acquire route delegates to validation and service | Holds | `src/app/api/locks/acquire/route.ts:22-28`. |
| Mutation success invalidates the same keys used for reads | Holds | Reads use `["dashboard", includeHistory, limit]` (`src/hooks/useLockDashboard.ts:19-23`); every mutation invalidates the `["dashboard"]` prefix (`:55`, `:71`, `:86`, `:101`, `:116`, `:136`). |
| Mutation failures surface explicit error messaging | Holds | Every handler in `DashboardShell` catches and sets an error flash (`src/components/dashboard/DashboardShell.tsx:87-92`, `:129-134`, ...). `apiFetch` surfaces `error.message` from the standard error body (`src/lib/http/client.ts:25-27`). |
| Not in the original focus list | — | Acquire conflicts are `200` (`src/app/api/locks/acquire/route.ts:28`). |

### Slice 5

| Reviewer focus | Verdict | Evidence |
| --- | --- | --- |
| Optimistic actors share the same expected version | Holds | `src/services/simulationService.ts:79`. Consequence verified by scratch check L15: run 1 → 1 success; an identical run 2 → 0. |
| Dashboard test checks server-side filter inputs | Holds | `tests/unit/dashboardService.test.ts:49-55`. |
| Docs paths and function names match the code | Mostly | Earlier docs omitted the renew/release/sweep endpoints from the hook list, ordered the `ACQUIRE_REQUESTED` write before `ensureScope()` (the code does the reverse), and described operator-wide lease management without flagging it. Corrected in place. |

### Stage notes revisited

- **Stage 6, "transaction plus raw `FOR UPDATE`".** Correct for pessimistic exclusion on an existing scope. The schema comment at `prisma/schema.prisma:3` says the same thing. The design does not extend the exclusion to optimistic winners (no holder assignment), which is the main gap between "pessimistic" and "optimistic" in this code.
- **Stage 8, "share the same `expectedVersion`".** Correct and verified. Two follow-on behaviours were not recorded at the time: optimistic winners are never released by the simulation (`src/services/simulationService.ts:82` releases only in `PESSIMISTIC` mode), and actors include the viewer (`:62`).
- **Stage 9, "permission rejection, validation rejection, invalid state transition, ownership-based visibility filtering".** Accurate list. None of the four tests touches a database or the `FOR UPDATE` path; see `docs/learning/testing-rationale.md`.

### What the simulation exercises, precisely

`runSimulation()` fans out with `Promise.all` and delays each actor by `floor(index / actorCount * jitterMs)` (`src/services/simulationService.ts:67-70`). With the dashboard defaults (5 actors, 250 ms) the start offsets are 0, 50, 100, 150, 200 ms (scratch check L14). Each actor's `acquireLock()` opens its own Prisma interactive transaction, so — unlike an in-memory demo — attempts that overlap in time genuinely contend on the PostgreSQL row lock, limited by the Prisma connection pool size. With `jitterMs: 0` (allowed, `src/lib/validation/simulationSchemas.ts:24`) all five start in the same tick. With the default 50 ms spacing, a typical local transaction finishes well inside the gap, so most attempts arrive after the previous one committed and are decided by the holder check rather than by waiting on the row lock. Both paths reach the same decision code; only the 0-jitter run demonstrates actual lock waiting. Whether waits occur on a given machine depends on database latency and was not measured here.
