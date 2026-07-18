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
