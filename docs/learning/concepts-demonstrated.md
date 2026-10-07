# Concepts Demonstrated

## Service layer
Where to look: `src/services/lockCoordinatorService.ts` - `acquireLock()`, `renewLock()`, `releaseLock()`, and `expireStaleLocks()` own the business rules instead of the route handlers.
Also see: `src/app/api/locks/acquire/route.ts` for the thin route that delegates into the service.
Risk if wrong: Business rules get duplicated across handlers and drift under maintenance.
In this code: every route body is the same five lines — `requireSession`, `assertPermission`, schema `parse`, service call, `jsonOk` (`src/app/api/locks/acquire/route.ts:22-28`, `src/app/api/locks/[lockId]/renew/route.ts:25-32`). The service functions are plain exported `async function`s taking a `Session`, so the simulation reuses `acquireLock()` and `releaseLock()` directly (`src/services/simulationService.ts:21`, `:72`, `:84`).
Gap: because the service trusts whatever `Session` it receives, callers can fabricate one. `runSimulation()` does exactly that for every actor (`:59-64`), which is why the simulation's leases are owned by users who never made a request.

## Repository pattern
Where to look: `src/repositories/lockScopeRepository.ts` - `lockScopeRow()` and `assignActiveHolder()` isolate data access and row-locking details.
Also see: `src/repositories/lockLeaseRepository.ts` for lease and audit persistence.
Risk if wrong: Transaction and query details leak into services and become harder to review for race conditions.
In this code: every write helper takes a `DbClient = Prisma.TransactionClient | PrismaClient` as its first argument (`src/repositories/lockScopeRepository.ts:17`, `src/repositories/lockLeaseRepository.ts:22`), so the service decides the transaction and the repository just runs inside it. That is the right shape for `FOR UPDATE` to mean anything.
Gap: the read helpers `findLeaseById()` and `listExpiredActiveLeases()` hard-wire the global `prisma` client (`src/repositories/lockLeaseRepository.ts:86-94`, `:163-175`), so the service has to re-read inside the transaction with raw `tx.lockLease.findUnique` (`src/services/lockCoordinatorService.ts:324-326`, `:379-381`, `:417-419`). That re-read is the important one; the leak is that the service reaches past the repository to do it. `getScopeByKey()` (`src/repositories/lockScopeRepository.ts:150-159`) is exported and unused.

## Zod validation boundary
Where to look: `src/lib/validation/lockSchemas.ts` - `acquireLockSchema` and `renewLockSchema` reject malformed lock requests before business logic runs.
Also see: `src/lib/validation/simulationSchemas.ts` for bounded concurrency simulation inputs.
Risk if wrong: Invalid mode/version combinations reach the service layer and create inconsistent state transitions.
In this code: the cross-field rule is enforced twice — `superRefine` in the schema (`src/lib/validation/lockSchemas.ts:38-46`) and an `ApiError(400, "EXPECTED_VERSION_REQUIRED")` in the service (`src/services/lockCoordinatorService.ts:168-174`). `toErrorResponse()` maps `ZodError` to `400 VALIDATION_ERROR` with `error.flatten()` details (`src/lib/http/responses.ts:34-45`). Simulation bounds: 2-12 actors, 0-3000 ms jitter, 10-5000 ms hold, 5-120 s TTL (`src/lib/validation/simulationSchemas.ts:22-25`).
Gap: the SENIOR NOTE about unbounded actor counts sits inside the `superRefine` that checks `expectedVersion` (`src/lib/validation/simulationSchemas.ts:30`); the actual bound is the `.max(12)` on line 22. Worst case per simulation is 12 concurrent interactive transactions plus 12 × 5 s holds — bounded, but large relative to a default Prisma pool.

## Auth/session flow
Where to look: `src/lib/auth/session.ts` - `getSessionFromRequest()` and `requireSession()` map the request to a server-trusted identity.
Also see: `src/app/api/session/route.ts` for the cookie-based demo session switch.
Risk if wrong: The client could impersonate other roles or operate without a real identity boundary.
In this code: there is no real identity boundary — that is the demo. The resolution order is header → cookie → `DEMO_SESSION_USER_ID` → `"user-admin"` (`src/lib/auth/session.ts:19`, `:23-26`), so an anonymous request is the most privileged user (scratch check L1). The useful lesson is narrower: roles are never read from the request.

## Role-based access control
Where to look: `src/lib/auth/permissions.ts` - `assertPermission()` and `assertCanManageLease()` separate broad role rules from per-record ownership rules.
Also see: `src/app/api/locks/expire-stale/route.ts` for an admin-only operational endpoint.
Risk if wrong: Low-privilege users could mutate shared coordination state or view another user's lock history.
In this code: the matrix is in one object (`src/lib/auth/permissions.ts:22-28`). Two entries deserve a second look: `"locks:manage"` includes `VIEWER` (`:25`), so viewers can acquire; and `assertCanManageLease()` restricts only viewers (`:43`), so operators can renew or release anyone's lease (scratch checks L2, L3, L4). The UI mirrors that rule exactly (`src/components/dashboard/LockTable.tsx:35-36`), so there is no client/server mismatch — the server rule itself is permissive.

## Pessimistic locking
Where to look: `src/services/lockCoordinatorService.ts` - the pessimistic branch inside `acquireLock()` writes a lease row and then calls `assignActiveHolder()`.
Also see: `src/repositories/lockScopeRepository.ts` - `lockScopeRow()` uses `FOR UPDATE` to serialize access.
Risk if wrong: Two services can both think they hold the same exclusive lease.
In this code: for two pessimistic callers the risk is handled — lock the scope row, then decide (`src/services/lockCoordinatorService.ts:98-107`); scratch check L5 shows the second caller rejected with `ACTIVE_LEASE_PRESENT` and a `FAILED` row. The risk is *not* handled across modes (an optimistic winner does not block a pessimistic caller, L6) or across expiry (a takeover leaves the old lease `ACTIVE`, L9), and the holder has no fencing number to present downstream (pessimistic `grantedVersion` is the unchanged scope version, `:268`).

## Optimistic concurrency control
Where to look: `src/services/lockCoordinatorService.ts` - the optimistic branch inside `acquireLock()` compares `lockedScope.version` to `expectedVersion`, then calls `incrementScopeVersion()`.
Also see: `src/lib/validation/lockSchemas.ts` for the `expectedVersion` requirement.
Risk if wrong: Write conflicts become lost updates instead of safe rejections.
In this code: the client supplies the version it last saw (`expectedVersion`, `src/lib/validation/lockSchemas.ts:35`) and the server compares it under the row lock (`src/services/lockCoordinatorService.ts:176`), then increments (`:223`). That is the textbook shape. Note what is being versioned: the *right to acquire*, not a business record. A successful optimistic acquire produces an `ACTIVE` lease that nothing ever releases in the simulation (`src/services/simulationService.ts:82`) and that does not exclude pessimistic callers.

## State transitions
Where to look: `src/services/lockCoordinatorService.ts` - `renewLock()` and `releaseLock()` both reject non-`ACTIVE` leases.
Also see: `tests/unit/lockCoordinatorService.test.ts` for the invalid release transition check.
Risk if wrong: Double releases, renewals of stale rows, and silent corruption of audit history.
In this code: double release is rejected (pre-check `:373-375`, in-transaction re-check `:383-385`; unit test `tests/unit/lockCoordinatorService.test.ts:43-71`). Renewal of an expired lease is rejected (`:318-320`, `:332-334`; scratch check L11). Release of an expired-but-unswept lease is **accepted** — `releaseLock()` never looks at `expiresAt` (L10). Lease rows never move backwards: there is no transition out of `RELEASED`, `EXPIRED`, or `FAILED`.

## Audit logging
Where to look: `src/repositories/lockLeaseRepository.ts` - `createAuditEvent()` appends readable events for success, rejection, renewal, release, expiry, and simulations.
Also see: `src/components/dashboard/EventFeed.tsx` for how those events surface operationally.
Risk if wrong: Race-condition debugging becomes guesswork because failed attempts and fallback behavior disappear.
In this code: every audit write in acquire, renew, release, and sweep happens inside the same transaction as the state change it describes (for example `src/services/lockCoordinatorService.ts:279-288` inside the transaction opened at `:80`), so a rolled-back attempt leaves no orphan events. Attribution caveats: sweep events are attributed to the admin who ran the sweep (`:440`), and simulation events to the impersonated actors. Takeover after expiry writes no event for the displaced lease.

## Background-job style workflow
Where to look: `src/services/simulationService.ts` - `runSimulation()` fans out actor work with `Promise.all()` and persists a `SimulationRun`.
Also see: `src/services/lockCoordinatorService.ts` - `expireStaleLocks()` is an operational sweep that behaves like a scheduled cleanup job.
Risk if wrong: Async workflows bypass the real coordination logic and teach the wrong production behavior.
In this code: neither is a background job. `runSimulation()` runs inside the HTTP request and the client waits for all actors (`src/services/simulationService.ts:67-98`); `expireStaleLocks()` runs only when an admin presses "Sweep stale locks" (`src/components/dashboard/DashboardShell.tsx:167-187`). Nothing schedules either. The simulation does use the real coordination path, and because each actor gets its own database transaction, overlapping actors genuinely contend on the row lock (most visibly with `jitterMs: 0`).

## Ownership-based data isolation
Where to look: `src/services/dashboardService.ts` - `getDashboardSnapshot()` computes `ownerFilter` and passes it into repository queries.
Also see: `src/repositories/lockLeaseRepository.ts` - `listVisibleLocks()` and `listRecentEvents()`, plus `src/repositories/simulationRunRepository.ts` - `listRecentSimulationRuns()`.
Risk if wrong: A viewer session can receive another user's lock rows even if the UI later hides them.
In this code: lease rows and simulation runs are filtered by owner in the `where` clause (`src/repositories/lockLeaseRepository.ts:125-129`, `src/repositories/simulationRunRepository.ts:47-51`). Scope rows are filtered by "active owner OR any lease ever", and they carry the current holder's id and expiry (`src/repositories/lockScopeRepository.ts:129-143`, `src/services/dashboardService.ts:41-50`) — a partial leak described in `docs/architecture/auth-and-permissions.md`.

## Concepts present in the code but not listed above

### Lease with server-clock expiry
Where to look: `expiresAt` computed at `src/services/lockCoordinatorService.ts:82` and `:336`; compared at `:107`, `:162`, `:318`, `:332`, `:426`.
In this code: every comparison uses the app server's `new Date()`. Two app servers with skewed clocks disagree about whether a lease is live. Using the database clock (`now()` in SQL) for both writing and comparing would remove that variable.

### Fencing token (issued, not enforced)
Where to look: `token` at `src/repositories/lockLeaseRepository.ts:43`; returned at `src/services/lockCoordinatorService.ts:250`, `:293`.
In this code: no endpoint accepts it. Scratch check L12 releases a lease by id alone.

### Idempotent sweeper
Where to look: `src/services/lockCoordinatorService.ts:414-454`.
In this code: per-lease transactions with lock-then-re-read make concurrent sweeps safe (scratch check L13: second sweep expires 0). This is the best-implemented concurrency control in the codebase.

### Two-phase check (pre-check outside, re-check inside)
Where to look: renew `:305-334`, release `:365-385`.
In this code: the outside check gives fast 404/403/409 answers without a transaction; the inside re-check is the one that counts. Renew's inside expiry check reuses the outside `now`, which leaves a small window.

## Multi-tenancy not included
Where to look: `docs/architecture/auth-and-permissions.md` - "Multi-tenancy note" explains how tenant scoping would be added later.
Also see: `src/services/dashboardService.ts` and `src/repositories/**` for the places where future tenant filters would live.
Risk if wrong: A later tenant migration would bolt filters into the UI instead of the server-side data boundary.
