# Request Lifecycle

Request: Acquire a pessimistic lock for `RESOURCE:invoice:demo-42`
1. `src/app/api/locks/acquire/route.ts` - `POST()` resolves the session, checks `locks:manage`, parses the request with `acquireLockSchema`, and calls `acquireLock()`.
2. `src/lib/auth/session.ts` - `requireSession()` maps the request to a known demo user.
3. `src/lib/auth/permissions.ts` - `assertPermission()` verifies the role can manage locks.
4. `src/lib/validation/lockSchemas.ts` - `acquireLockSchema.parse()` validates scope, mode, TTL, and fallback strategy.
5. `src/services/lockCoordinatorService.ts` - `acquireLock()` opens a transaction, writes an `ACQUIRE_REQUESTED` audit event, and decides whether the request wins or conflicts.
6. `src/repositories/lockScopeRepository.ts` - `ensureScope()` creates or updates the scope row, then `lockScopeRow()` locks it with `FOR UPDATE`.
7. `src/repositories/lockLeaseRepository.ts` - `createLease()` records the active lease row and `createAuditEvent()` appends the `ACQUIRED` event.
8. `src/repositories/lockScopeRepository.ts` - `assignActiveHolder()` updates the scope row with the active pessimistic holder and expiry.
9. Returns `200` with `{ data: { ok, lockId, token, mode, expiresAt, grantedVersion } }`

Request: Acquire an optimistic lock with a stale `expectedVersion`
1. `src/app/api/locks/acquire/route.ts` - `POST()` resolves session, permission, and validated input.
2. `src/lib/auth/session.ts` - `requireSession()` authenticates the caller.
3. `src/lib/auth/permissions.ts` - `assertPermission()` allows lock management.
4. `src/lib/validation/lockSchemas.ts` - `acquireLockSchema.parse()` enforces that optimistic mode includes `expectedVersion`.
5. `src/services/lockCoordinatorService.ts` - `acquireLock()` loads the scope inside a transaction and compares `lockedScope.version` against `expectedVersion`.
6. `src/repositories/lockLeaseRepository.ts` - `createLease()` writes a `FAILED` lease row and `createAuditEvent()` records `ACQUIRE_REJECTED` plus `FALLBACK_TRIGGERED`.
7. Returns `200` with `{ data: { ok: false, status: "CONFLICT", fallback, conflictReason: "VERSION_CONFLICT" } }`

Request: Viewer attempts to run stale-lock cleanup and gets rejected
1. `src/app/api/locks/expire-stale/route.ts` - `POST()` resolves the session and checks admin-only access before any sweeper logic runs.
2. `src/lib/auth/session.ts` - `requireSession()` resolves the viewer session.
3. `src/lib/auth/permissions.ts` - `assertPermission(session, "locks:expire")` throws `FORBIDDEN`.
4. `src/lib/http/responses.ts` - `toErrorResponse()` converts the thrown `ApiError` into JSON.
5. Returns `403` with `{ error: { code: "FORBIDDEN", message } }`

Request: Renew an active pessimistic lease
1. `src/app/api/locks/[lockId]/renew/route.ts` - `POST()` resolves session, checks `locks:manage`, parses `renewLockSchema`, and calls `renewLock()`.
2. `src/lib/auth/session.ts` - `requireSession()` authenticates the request.
3. `src/lib/auth/permissions.ts` - `assertPermission()` enforces route-level role access.
4. `src/lib/validation/lockSchemas.ts` - `renewLockSchema.parse()` validates the new TTL.
5. `src/services/lockCoordinatorService.ts` - `renewLock()` loads the lease, checks ownership with `assertCanManageLease()`, verifies the current state, then opens a transaction.
6. `src/repositories/lockScopeRepository.ts` - `lockScopeRow()` locks the scope row so renewal cannot race with stale cleanup or reacquisition.
7. `src/repositories/lockLeaseRepository.ts` - `renewLease()` extends the TTL and `createAuditEvent()` writes `RENEWED`.
8. `src/repositories/lockScopeRepository.ts` - `assignActiveHolder()` updates the visible pessimistic holder expiry.
9. Returns `200` with `{ data: { id, expiresAt, renewedAt, ... } }`
