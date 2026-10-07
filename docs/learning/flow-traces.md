# Flow Traces

## Flow: Acquire pessimistic lease from the dashboard
1. `src/components/dashboard/AcquireLockForm.tsx` - form submit calls the `onSubmit` prop with scope, mode, TTL, and fallback data.
2. `src/components/dashboard/DashboardShell.tsx` - `onSubmit` calls `acquireLock.mutateAsync(payload)`.
3. `src/hooks/useLockDashboard.ts` - `useAcquireLockMutation()` fires `POST /api/locks/acquire`.
4. `src/app/api/locks/acquire/route.ts` - `POST()` resolves session, checks `assertPermission(session, "locks:manage")`, validates `acquireLockSchema`, and calls `acquireLock()`.
5. `src/lib/auth/session.ts` - `requireSession()` resolves the demo user.
6. `src/lib/auth/permissions.ts` - `assertPermission()` enforces the route-level role rule.
7. `src/lib/validation/lockSchemas.ts` - `acquireLockSchema.parse()` validates the payload.
8. `src/services/lockCoordinatorService.ts` - `acquireLock()` opens a transaction and decides whether the request acquires or conflicts.
9. `src/repositories/lockScopeRepository.ts` - `ensureScope()` upserts the scope and `lockScopeRow()` locks it with `FOR UPDATE`.
10. `src/repositories/lockLeaseRepository.ts` - `createLease()` writes the active lease and `createAuditEvent()` records `ACQUIRE_REQUESTED` plus `ACQUIRED`.
11. `src/repositories/lockScopeRepository.ts` - `assignActiveHolder()` records the active pessimistic holder on the scope row.
12. Returns `{ ok: true, lockId, token, expiresAt }`

## Flow: Optimistic acquisition rejected on version conflict
1. `src/components/dashboard/AcquireLockForm.tsx` - submit includes `mode: "OPTIMISTIC"` and `expectedVersion`.
2. `src/components/dashboard/DashboardShell.tsx` - `acquireLock.mutateAsync(payload)` sends the request.
3. `src/hooks/useLockDashboard.ts` - `useAcquireLockMutation()` fires `POST /api/locks/acquire`.
4. `src/app/api/locks/acquire/route.ts` - `POST()` validates the optimistic request and calls `acquireLock()`.
5. `src/services/lockCoordinatorService.ts` - `acquireLock()` compares `lockedScope.version` to `input.expectedVersion`.
6. `src/repositories/lockLeaseRepository.ts` - `createLease()` stores a `FAILED` lease row.
7. `src/repositories/lockLeaseRepository.ts` - `createAuditEvent()` writes `ACQUIRE_REJECTED` and then `FALLBACK_TRIGGERED`.
8. Returns `{ ok: false, status: "CONFLICT", conflictReason: "VERSION_CONFLICT", fallback }`

## Flow: Viewer denied stale-lock sweep
1. `src/components/dashboard/DashboardShell.tsx` - a viewer tries to trigger the stale sweep, or calls the endpoint directly.
2. `src/hooks/useLockDashboard.ts` - `useExpireStaleLocksMutation()` fires `POST /api/locks/expire-stale`.
3. `src/app/api/locks/expire-stale/route.ts` - `POST()` resolves session and calls `assertPermission(session, "locks:expire")`.
4. `src/lib/auth/session.ts` - `requireSession()` resolves the viewer.
5. `src/lib/auth/permissions.ts` - `assertPermission()` throws `FORBIDDEN`.
6. `src/lib/http/responses.ts` - `toErrorResponse()` converts the exception into a `403`.
7. Returns `{ error: { code: "FORBIDDEN" } }`

## Flow: Renew active pessimistic lease
1. `src/components/dashboard/LockTable.tsx` - "Renew +30s" button calls the `onRenew(lock.id)` prop.
2. `src/components/dashboard/DashboardShell.tsx` - `onRenew` calls `renewLock.mutateAsync({ lockId, ttlSeconds: 30 })`.
3. `src/hooks/useLockDashboard.ts` - `useRenewLockMutation()` fires `POST /api/locks/[lockId]/renew`.
4. `src/app/api/locks/[lockId]/renew/route.ts` - `POST()` authenticates, authorizes, validates `renewLockSchema`, and calls `renewLock()`.
5. `src/services/lockCoordinatorService.ts` - `renewLock()` loads the lease, runs `assertCanManageLease()`, and opens a transaction.
6. `src/repositories/lockScopeRepository.ts` - `lockScopeRow()` synchronizes renewal with acquisition and stale cleanup.
7. `src/repositories/lockLeaseRepository.ts` - `renewLease()` extends the expiry.
8. `src/repositories/lockScopeRepository.ts` - `assignActiveHolder()` updates the visible holder expiry on the scope row.
9. `src/repositories/lockLeaseRepository.ts` - `createAuditEvent()` records `RENEWED`.
10. Returns the updated lease payload.

## Flow: Release active lease
1. `src/components/dashboard/LockTable.tsx` - "Release" button calls the `onRelease(lock.id)` prop.
2. `src/components/dashboard/DashboardShell.tsx` - `onRelease` calls `releaseLock.mutateAsync({ lockId, reason })`.
3. `src/hooks/useLockDashboard.ts` - `useReleaseLockMutation()` fires `POST /api/locks/[lockId]/release`.
4. `src/app/api/locks/[lockId]/release/route.ts` - `POST()` authenticates, authorizes, validates `releaseLockSchema`, and calls `releaseLock()`.
5. `src/services/lockCoordinatorService.ts` - `releaseLock()` loads the lease, runs `assertCanManageLease()`, and verifies `status === "ACTIVE"`.
6. `src/repositories/lockScopeRepository.ts` - `lockScopeRow()` synchronizes the release with concurrent coordination changes.
7. `src/repositories/lockLeaseRepository.ts` - `markLeaseReleased()` updates the lease state.
8. `src/repositories/lockScopeRepository.ts` - `clearActiveHolder()` clears the scope holder if that lease still owns it.
9. `src/repositories/lockLeaseRepository.ts` - `createAuditEvent()` records `RELEASED`.
10. Returns the released lease payload.

## Flow: Run contention simulation
1. `src/components/dashboard/SimulationPanel.tsx` - submit calls the `onSubmit` prop with actor count, mode, TTL, jitter, and hold timing.
2. `src/components/dashboard/DashboardShell.tsx` - `onSubmit` calls `runSimulation.mutateAsync(payload)`.
3. `src/hooks/useLockDashboard.ts` - `useRunSimulationMutation()` fires `POST /api/simulations/run`.
4. `src/app/api/simulations/run/route.ts` - `POST()` authenticates, authorizes, validates `runSimulationSchema`, and calls `runSimulation()`.
5. `src/services/simulationService.ts` - `runSimulation()` creates or loads the scope, records a `SimulationRun`, and fans out `Promise.all()` actor attempts.
6. `src/services/lockCoordinatorService.ts` - `acquireLock()` handles each actor request using the same production lock path as the normal API.
7. `src/services/lockCoordinatorService.ts` - `releaseLock()` runs for successful pessimistic actors after the hold delay.
8. `src/repositories/simulationRunRepository.ts` - `finishSimulationRun()` stores success and failure counts.
9. `src/repositories/lockLeaseRepository.ts` - `createAuditEvent()` records `SIMULATION_RECORDED`.
10. Returns `{ simulationRunId, successCount, failureCount, results }`

Correction to step 7 of this flow: `releaseLock()` runs only for successful **pessimistic** actors (`src/services/simulationService.ts:82`). An optimistic winner's lease stays `ACTIVE` until its TTL passes and an admin sweeps.

---

## Line numbers for the flows above

| Flow step | File:line |
| --- | --- |
| Acquire: form submit | `src/components/dashboard/AcquireLockForm.tsx:40-51` |
| Acquire: shell handler | `src/components/dashboard/DashboardShell.tsx:113-135` |
| Acquire: hook | `src/hooks/useLockDashboard.ts:61-74` |
| Acquire: route | `src/app/api/locks/acquire/route.ts:20-32` |
| Acquire: service | `src/services/lockCoordinatorService.ts:76-302` |
| Acquire: upsert + row lock | `src/repositories/lockScopeRepository.ts:38-57`, `:59-78` |
| Optimistic compare | `src/services/lockCoordinatorService.ts:176` |
| Viewer sweep denial | `src/app/api/locks/expire-stale/route.ts:22` → `src/lib/auth/permissions.ts:30-34` → `src/lib/http/responses.ts:21-31` |
| Renew: button | `src/components/dashboard/LockTable.tsx:55-61` |
| Renew: service | `src/services/lockCoordinatorService.ts:304-362` |
| Release: button | `src/components/dashboard/LockTable.tsx:62-68` |
| Release: service | `src/services/lockCoordinatorService.ts:364-408` |
| Simulation: panel | `src/components/dashboard/SimulationPanel.tsx:24-60` |
| Simulation: service | `src/services/simulationService.ts:41-131` |

On "Viewer denied stale-lock sweep" step 1: in the UI the button is disabled for anyone but `ADMIN` (`src/components/dashboard/DashboardShell.tsx:169`), so a viewer reaches this flow only by calling the endpoint directly. Conversely, a client that sends **no** identity at all reaches the sweeper as the admin (`src/lib/auth/session.ts:19`, `:26`).

## Flow: Operator releases someone else's lease

Reproduced by scratch check L4.

1. Ada (ADMIN) acquires `RESOURCE:invoice:demo-42` pessimistically; the scope's `activeLeaseId` points at her lease (`src/services/lockCoordinatorService.ts:272-277`).
2. Omar (OPERATOR) sees Ada's row in the ledger with Renew and Release buttons, because `canManage = session.role !== "VIEWER" || ...` (`src/components/dashboard/LockTable.tsx:35-36`).
3. `POST /api/locks/<Ada's lease>/release` → `assertPermission("locks:manage")` passes (`src/app/api/locks/[lockId]/release/route.ts:26`).
4. `releaseLock()` → `assertCanManageLease(Omar, "user-admin")` does not throw, because Omar is not a viewer (`src/lib/auth/permissions.ts:43`).
5. Inside the transaction the lease is still `ACTIVE` (`src/services/lockCoordinatorService.ts:383`) → `RELEASED` (`:387`); the scope holder matches, so it is cleared (`:389-391`).
6. Ada's service still believes it holds the lock. The next acquirer gets it immediately.

The `RELEASED` event's actor is Omar (`:396`), so the audit log does show what happened.

## Flow: Pessimistic takeover after expiry leaves two ACTIVE rows

Reproduced by scratch check L9 (in-memory model of the transaction logic).

1. t=0: Ada acquires pessimistically with `ttlSeconds: 30`. Lease A `ACTIVE`, `grantedVersion: 0`; scope holder = A, expiry t+30 s.
2. Nobody renews. No sweep runs (nothing schedules it).
3. t=31 s: Omar acquires the same scope. Inside the transaction, `activeLeaseStillValid` is false (`src/services/lockCoordinatorService.ts:104-107`).
4. `:159-165` — holder present but expired → `clearActiveHolder()`. Lease A's row is untouched.
5. `:260-277` — lease B `ACTIVE`, `grantedVersion: 0` (scope version was never incremented); scope holder = B.
6. Ledger (`listVisibleLocks` with `includeHistory` default `true`, `src/lib/validation/lockSchemas.ts:16-19`) now shows A and B both `ACTIVE`.
7. If Ada's paused worker now calls release on A: status is `ACTIVE`, no expiry check → `RELEASED` (`:383-387`); `activeLeaseId` is B, so the scope holder is left alone (`:389`). (Scratch check L10.)
8. If Ada's worker calls renew on A instead: `expiresAt <= now` → `409 LOCK_EXPIRED` (`:318-320`). (Scratch check L11.)

Takeaway: the scope row stays correct (B is the holder), the lease table does not, and a downstream system could not use `grantedVersion` to tell A's writes from B's.

## Flow: Optimistic winner plus pessimistic caller

Reproduced by scratch check L6.

1. Ada acquires optimistically with `expectedVersion: 0` on a fresh scope. Under the row lock, version 0 matches (`:176`), version becomes 1 (`:223`), lease A `ACTIVE`, `grantedVersion: 1`. No holder assignment.
2. Omar acquires pessimistically. The scope has no `activeLeaseId`, so `activeLeaseStillValid` is false; the takeover branch does nothing; lease B `ACTIVE` becomes holder (`:260-277`).
3. Both A and B are `ACTIVE`. The scope table shows `Active mode: PESSIMISTIC`, owner `user-operator`; Ada's lease is invisible there.

The reverse order (scratch check L7) is rejected: a valid pessimistic holder blocks the optimistic caller at `:109`.

## Flow: Two optimistic simulation runs in a row

Reproduced by scratch check L15 (the decision logic for five actors, run serially, which is the order the row lock would impose).

1. Run 1, `expectedVersion: 0`, fresh scope: actor 1 matches and increments the version to 1; actors 2-5 see version 1 and get `VERSION_CONFLICT` with `FAILED` rows. `successCount: 1`.
2. The winner's lease is not released (`src/services/simulationService.ts:82`).
3. Run 2 with the panel unchanged (`expectedVersion` still 0, `src/components/dashboard/SimulationPanel.tsx:30`): all five actors mismatch. `successCount: 0`.

What the dashboard shows: "Simulation finished with 0 successes and 5 failures." (`src/components/dashboard/DashboardShell.tsx:145`). That is correct behaviour for optimistic concurrency, but easy to misread as a bug.

## Flow: Anonymous sweep

1. `curl -X POST <host>/api/locks/expire-stale` with no headers and no cookies.
2. `src/lib/auth/session.ts:23-26` → `DEFAULT_DEMO_USER_ID` → `"user-admin"` unless `DEMO_SESSION_USER_ID` is set (`:19`).
3. `assertPermission(session, "locks:expire")` passes for ADMIN (`src/lib/auth/permissions.ts:26`).
4. `expireStaleLocks()` runs; every `EXPIRED` event is attributed to `user-admin` (`src/services/lockCoordinatorService.ts:440`).

This is the endpoint the integration test protects (`tests/integration/expireStaleRoute.test.ts`). The test mocks the session, so it cannot see this path.
