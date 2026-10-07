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

## Corrections to the steps above

- Step 3 says every protected request "passes through this boundary". True — but with no header and no cookie, the boundary yields the admin (`src/lib/auth/session.ts:19`, `:26`). Read that line before trusting any "admin-only" claim.
- Step 4's "route-level role checks and service-level ownership checks solve different security problems" is right in principle. In this code the service-level ownership check restricts only viewers (`src/lib/auth/permissions.ts:43`); operators pass it for every lease.
- Step 5 lists `src/app/api/locks/route.ts` as parsing `acquireLockSchema`. That route parses `listLocksQuerySchema` (`src/app/api/locks/route.ts:25-28`); `acquireLockSchema` is parsed only in the acquire route, and the renew/release routes parse `renewLockSchema` / `releaseLockSchema`.
- Step 6 says `lockScopeRepository.ts` is called by `simulationService.ts`. Correct — but only `ensureScope()` (`src/services/simulationService.ts:44-50`); the simulation never takes the row lock itself.
- Step 11 says the hook calls four endpoints. It calls seven (`src/hooks/useLockDashboard.ts:25-139`), including renew, release, and expire-stale.

## Goal / Check exercise ladder

Rungs marked **[RUN]** were executed during the verification pass (method and results below). The others need the real project with a database and `npm test`.

### Rung 1 — identity resolution
**Goal:** Predict the session for (a) no header/cookie, (b) cookie `user-viewer`, (c) header `user-operator` + cookie `user-viewer`, (d) header `nobody`.
**Check [RUN, L1]:** (a) ADMIN, (b) VIEWER, (c) OPERATOR, (d) `null` → 401 via `requireSession()`. Passed.

### Rung 2 — the permission table
**Goal:** Which roles hold `locks:manage` and `locks:expire`?
**Check [RUN, L2]:** `locks:manage` includes VIEWER; `locks:expire` is ADMIN only; VIEWER lacks `simulations:run`. Passed (`src/lib/auth/permissions.ts:22-28`).

### Rung 3 — the ownership rule
**Goal:** Who may release a lease owned by `user-admin`?
**Check [RUN, L3, L4]:** Operator: yes. Viewer: no. Viewer on her own lease: yes. End-to-end in the model, an operator releases the admin's active pessimistic lease and the scope holder is cleared. Passed.

### Rung 4 — pessimistic exclusion
**Goal:** Two pessimistic acquires on one scope, serialized by the row lock.
**Check [RUN, L5]:** Second returns `ACTIVE_LEASE_PRESENT` and leaves one `FAILED` lease row. Passed.

### Rung 5 — cross-mode exclusion
**Goal:** Does an optimistic winner block a pessimistic caller? Does the reverse hold?
**Check [RUN, L6, L7]:** Optimistic-then-pessimistic → both succeed, two `ACTIVE` leases. Pessimistic-then-optimistic → optimistic rejected. Passed (asymmetry confirmed).

### Rung 6 — optimistic stacking
**Goal:** Two optimistic acquirers, each with the current version.
**Check [RUN, L8]:** Both succeed (`grantedVersion` 1 then 2), both `ACTIVE`. Passed.

### Rung 7 — takeover and fencing
**Goal:** After a pessimistic lease expires unswept, a second caller acquires. What happens to the first lease row and to `grantedVersion`?
**Check [RUN, L9]:** First row stays `ACTIVE`; both holders got `grantedVersion: 0`. Passed.

### Rung 8 — what the stale holder can still do
**Goal:** Can the displaced holder release? Renew?
**Check [RUN, L10, L11]:** Release succeeds (no expiry check) and does not touch the new holder; renew fails with `LOCK_EXPIRED`. Passed.

### Rung 9 — is the token needed?
**Check [RUN, L12]:** Release by `lockId` alone succeeds. Passed — the token is not a credential.

### Rung 10 — sweep idempotency
**Check [RUN, L13]:** Two sweeps after expiry: 1 then 0; scope holder cleared. Passed.

### Rung 11 — simulation plan
**Goal:** Compute start offsets and actors for the defaults.
**Check [RUN, L14]:** Offsets 0/50/100/150/200 ms; actors admin, operator, viewer, admin, operator; with `jitterMs: 0` all offsets are 0. Passed.

### Rung 12 — repeating the optimistic simulation
**Check [RUN, L15]:** With the panel's default `expectedVersion: 0`, run 1 → 1 success; identical run 2 → 0; exactly one `ACTIVE` lease (run 1's winner, never released). Passed.

### Rung 13 — the real row lock (needs PostgreSQL)
**Goal:** Observe a lock wait.
**Check:** Run the simulation with `PESSIMISTIC`, `actorCount: 12`, `jitterMs: 0`, `holdMs: 2000`. Expect exactly one `ACQUIRED` and eleven `CONFLICT`s, with the conflicting transactions having waited at `lockScopeRow()`. Repeat against a never-used `scopeKey` and watch for unique-constraint errors from `ensureScope()` (see `docs/architecture/request-lifecycle.md`).

### Rung 14 — fix the takeover (needs the project)
**Goal:** Make rung 7 end with one `ACTIVE` lease and increasing `grantedVersion`.
**Check:** Mark the displaced lease `EXPIRED` in the takeover branch (`src/services/lockCoordinatorService.ts:159-165`) and increment the scope version in the pessimistic branch; add a unit test with mocked repositories asserting `markLeaseExpired` is called.

### Rung 15 — restrict release to the holder (needs the project)
**Check:** Change `assertCanManageLease()` to allow only owner or ADMIN and assert the operator-release case now rejects.

## How the [RUN] checks were executed

- No packages were installed, no database was started, and the repository's vitest suite was **not** run.
- The decision logic was transcribed, types removed, from `src/lib/auth/session.ts`, `src/lib/auth/permissions.ts`, `src/data/demoUsers.ts`, `src/services/lockCoordinatorService.ts` (acquire, renew, release, sweep), the scope and lease repository write helpers, and the actor/jitter computation in `src/services/simulationService.ts`, into a scratch `.mjs` module run with `node --test` (Node 22).
- Prisma was replaced by an in-memory store whose operations run one at a time. That models what `SELECT ... FOR UPDATE` guarantees for transactions on the same scope row; it does not model lock waits, connection-pool limits, `upsert` races on a brand-new scope, or rollback. Transaction bodies that return early are modelled as committing, which matches Prisma's behaviour for a callback that returns rather than throws.
- Result: 15 checks, 15 passing.

## Scope note (honesty cap)

The documentation set was asked to grow five- to seven-fold. It has grown to about 2.7 times its original length (roughly 5,300 to 14,600 words), which is as far as grounded material goes for this codebase: seven API routes, one coordinator service with four operations, three small repositories, and a 46-line permission file. Going further would have meant restating the same lines or writing general distributed-locking material that this code does not demonstrate. The added material is line-referenced traces, verified corrections to earlier claims, and the executed checks above.
