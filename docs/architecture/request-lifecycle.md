# Request Lifecycle

Request: Acquire a pessimistic lock for `RESOURCE:invoice:demo-42`
1. `src/app/api/locks/acquire/route.ts` - `POST()` resolves the session, checks `locks:manage`, parses the request with `acquireLockSchema`, and calls `acquireLock()`.
2. `src/lib/auth/session.ts` - `requireSession()` maps the request to a known demo user.
3. `src/lib/auth/permissions.ts` - `assertPermission()` verifies the role can manage locks.
4. `src/lib/validation/lockSchemas.ts` - `acquireLockSchema.parse()` validates scope, mode, TTL, and fallback strategy.
5. `src/services/lockCoordinatorService.ts` - `acquireLock()` opens a transaction, upserts the scope, writes an `ACQUIRE_REQUESTED` audit event, and decides whether the request wins or conflicts.
6. `src/repositories/lockScopeRepository.ts` - `ensureScope()` creates or updates the scope row (this happens *before* the audit write, `src/services/lockCoordinatorService.ts:83-96`), then `lockScopeRow()` locks it with `FOR UPDATE`.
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

---

## Line-referenced acquire (pessimistic), with the transaction boundary

Everything between `BEGIN` and `COMMIT` below runs inside the single `db.$transaction(async (tx) => ...)` opened at `src/services/lockCoordinatorService.ts:80`.

| Step | Location | What happens |
| --- | --- | --- |
| 1 | `src/components/dashboard/AcquireLockForm.tsx:21-28` | Defaults: `RESOURCE`, `invoice:demo-42`, `PESSIMISTIC`, 30 s, `QUEUE_RETRY`. |
| 2 | `src/hooks/useLockDashboard.ts:61-74` | `POST /api/locks/acquire`; invalidates `["dashboard"]` on success. |
| 3 | `src/app/api/locks/acquire/route.ts:22-26` | `requireSession` → `assertPermission("locks:manage")` → `acquireLockSchema.parse` → `acquireLock`. |
| 4 | `src/lib/validation/lockSchemas.ts:27-46` | `ttlSeconds` 5-600 (default 30), `fallbackStrategy` default `RETURN_CONFLICT`, `superRefine` requires `expectedVersion` for optimistic. |
| BEGIN | `src/services/lockCoordinatorService.ts:80` | Interactive transaction. |
| 5 | `:81-82` | `now` and `expiresAt` from the **app** clock. |
| 6 | `:83-88` → `src/repositories/lockScopeRepository.ts:38-57` | `upsert` on `scopeType_scopeKey`; update branch overwrites `displayName`/`metadata`. |
| 7 | `:90-96` | `ACQUIRE_REQUESTED` event; `payload` is the whole input object. |
| 8 | `:98` → `src/repositories/lockScopeRepository.ts:59-78` | Raw `SELECT ... FOR UPDATE`. A concurrent transaction on the same scope waits here. |
| 9 | `:104-107` | `activeLeaseStillValid` = holder id set **and** holder expiry `> now`. |
| 10a | `:109-157` | Conflict: `FAILED` lease, `ACQUIRE_REJECTED`, `FALLBACK_TRIGGERED`, return `{ ok: false, status: "CONFLICT", conflictReason: "ACTIVE_LEASE_PRESENT" }`. |
| 10b | `:159-165` | Holder present but expired: `clearActiveHolder()`. The old lease row is **not** marked `EXPIRED`. |
| 11 | `:260-270` | `ACTIVE` lease with `grantedVersion: lockedScope.version` (not incremented). |
| 12 | `:272-277` → `src/repositories/lockScopeRepository.ts:93-113` | Scope now points at the new lease, `activeMode: "PESSIMISTIC"`. |
| 13 | `:279-288` | `ACQUIRED` event. |
| COMMIT | `:301` | Callback returns; Prisma commits. The row lock is released. |
| 14 | `src/app/api/locks/acquire/route.ts:28` | `200 { data: outcome }` — for both success and conflict. |
| 15 | `src/components/dashboard/DashboardShell.tsx:115-128` | `ok` → success flash; otherwise warning flash with `fallback.message`. |

### Why step 8 is the atomicity point — and what comes before it

Two concurrent pessimistic acquires for the same scope both reach step 8. The first takes the row lock; the second blocks. When the first commits (with `activeLeaseId` set), the second's `SELECT ... FOR UPDATE` returns the *committed* row, sees a valid holder at step 9, and takes the conflict branch. That is the textbook "lock the row, then decide" pattern, and it is correct for an existing scope row.

Steps 6 and 7 run *before* the row lock. Step 6 is an `upsert` keyed on the compound unique `(scopeType, scopeKey)`. For a scope that already exists, the update branch also takes a row lock (Postgres locks updated rows), so concurrent callers are already serialized from step 6 on. For a scope that does **not** exist yet, two callers can both try the create branch; Prisma documents that `upsert` can then fail with a unique-constraint error unless it is executed as a native database upsert. Whether this particular call qualifies was not verified in this pass. If it does not, the very first burst of concurrent acquires on a brand-new scope can produce one success and some 500 errors rather than clean conflicts. The simulator triggers exactly this case when pointed at a new `scopeKey`, except that `runSimulation()` creates the scope first in its own transaction (`src/services/simulationService.ts:44-50`), which sidesteps it for simulations.

## Line-referenced acquire (optimistic)

Same as above through step 10b, then:

| Step | Location | What happens |
| --- | --- | --- |
| O1 | `:168-174` | Defensive re-check that `expectedVersion` exists → `400 EXPECTED_VERSION_REQUIRED`. Unreachable through the route (Zod already enforces it), reachable from the simulation service if called without the schema. Because it throws, the transaction rolls back and the `ACQUIRE_REQUESTED` event from step 7 is discarded. |
| O2 | `:176-221` | Version mismatch: `FAILED` lease, two events, `conflictReason: "VERSION_CONFLICT"`. |
| O3 | `:223` | `incrementScopeVersion()` → new version. |
| O4 | `:224-234` | `ACTIVE` lease, `grantedVersion` = new version. |
| O5 | `:236-245` | `ACQUIRED` event. |
| — | — | **No** `assignActiveHolder()`. The scope does not record this lease as holder. |

Note the asymmetry with step 9: an optimistic caller *is* blocked by a valid pessimistic holder (step 9 runs before the mode branch), but a pessimistic caller is *not* blocked by an optimistic winner. Scratch checks L6 and L7 confirm both directions.

## Line-referenced renew

| Step | Location | What happens |
| --- | --- | --- |
| 1 | `src/components/dashboard/LockTable.tsx:35-36`, `:55-61` | Button shown for any non-viewer, or for the owner. |
| 2 | `src/components/dashboard/DashboardShell.tsx:196-209` | Always `ttlSeconds: 30`. |
| 3 | `src/app/api/locks/[lockId]/renew/route.ts:25-30` | Session, `locks:manage`, `renewLockSchema` (5-600), service. |
| 4 | `src/services/lockCoordinatorService.ts:305` | `findLeaseById()` with the **global** client, outside any transaction. |
| 5 | `:311` | `assertCanManageLease()` — only viewers are owner-checked. |
| 6 | `:313-320` | Status must be `ACTIVE`; `now` captured at `:317`; expiry must be in the future. |
| BEGIN | `:322` | |
| 7 | `:323-330` | Lock scope row; re-read lease inside the transaction; still `ACTIVE`? |
| 8 | `:332-334` | Re-check expiry using the **same `now` from step 6**. If step 7 waited on the row lock, `now` is stale by the wait time. |
| 9 | `:336-337` | New expiry = `now + ttl` (replace, not extend). |
| 10 | `:339-347` | If pessimistic **and** still the scope holder, push the new expiry to the scope. |
| 11 | `:349-358` | `RENEWED` event. |
| COMMIT | `:361` | |

The stale `now` in step 8 is a small window, but it is a real one: a lease that expires while its renew request is waiting on the scope row lock (for example, behind a slow sweep) will still be renewed. Capturing `now` again after `lockScopeRow()` closes it.

## Line-referenced release

Same pre-check shape as renew (`src/services/lockCoordinatorService.ts:365-375`), then inside the transaction (`:377-407`): lock the scope row, re-read the lease, require `ACTIVE`, `markLeaseReleased()`, clear the scope holder only if this lease is still the holder (`:389-391`), write `RELEASED`. **There is no expiry check anywhere in release.** An expired lease that no sweep has touched can still be released (scratch check L10). Because of the holder check at `:389`, this cannot clear a newer holder, which is the important property; the cost is a misleading `RELEASED` audit entry.

## Line-referenced stale sweep

| Step | Location | What happens |
| --- | --- | --- |
| 1 | `src/components/dashboard/DashboardShell.tsx:167-187` | Button enabled only for `ADMIN` (`:169`). |
| 2 | `src/app/api/locks/expire-stale/route.ts:21-25` | Session, `locks:expire` (ADMIN only), service. |
| 3 | `src/services/lockCoordinatorService.ts:411` → `src/repositories/lockLeaseRepository.ts:163-175` | All `ACTIVE` leases with `expiresAt <= now`, read outside any transaction. |
| 4 | `:414-454` | **One transaction per lease**, sequentially. |
| 5 | `:416-428` | Lock the scope row, re-read the lease, skip it if no longer `ACTIVE` or no longer expired (renewed meanwhile). |
| 6 | `:430` | `markLeaseExpired()` (also sets `releasedAt`). |
| 7 | `:433-435` | Clear the scope holder only if this lease is still it. |
| 8 | `:437-446` | `EXPIRED` event attributed to the **admin who ran the sweep**. |
| 9 | `:456-459` | `{ expiredCount, expiredLockIds }`. |

The SENIOR NOTE at `:432` says cleanup "must be idempotent because multiple sweepers might run at once". The re-read in step 5 is what delivers that: a second sweeper that loaded the same candidate in step 3 will find it no longer `ACTIVE` and skip it. Scratch check L13 runs the sweep twice and gets `1` then `0`.

Nothing calls the sweep automatically. Expired leases remain `ACTIVE` in the ledger until an admin presses the button, even though acquire ignores them (step 9 compares expiry, not status). The 5-second dashboard poll (`src/hooks/useLockDashboard.ts:39`) re-reads but does not expire anything.

## Debugging scenarios

**"The ledger shows two ACTIVE leases on the same scope."** Either an optimistic winner plus a later pessimistic holder (domain-model drift 1), or a pessimistic takeover after expiry that left the old row `ACTIVE` (drift 2). Distinguish by `mode` and `expiresAt`: if one row's `expiresAt` is in the past, it is drift 2 and the sweep will fix it.

**"An operator released my lease."** Expected with the current rule (`src/lib/auth/permissions.ts:43`). The `RELEASED` event's `actorName` (`src/services/dashboardService.ts:72`) shows who did it.

**"I ran the optimistic simulation twice and the second run had zero successes."** The panel's `expectedVersion` defaults to 0 (`src/components/dashboard/SimulationPanel.tsx:30`); the first run's winner incremented the scope version to 1, so every actor in the second run mismatches. Read the current version from the scope table and type it in. Scratch check L15 reproduces this.

**"Acquire fails with a 500 on a fresh database."** Nothing in the repository creates `User` rows, and `LockAuditEvent.actorUserId` and `LockLease.ownerUserId` are foreign keys to `User` (`prisma/schema.prisma:133`, `:112`). The first write in `acquireLock()` that names a user — the `ACQUIRE_REQUESTED` event at `src/services/lockCoordinatorService.ts:90-96` — will violate the constraint and `toErrorResponse()` will return `500 INTERNAL_SERVER_ERROR` (`src/lib/http/responses.ts:47-55`). Insert the three users from `src/data/demoUsers.ts` into the `User` table first. (This follows from the schema and the absence of any seed; it was not reproduced against a live database in this pass.)

**"The scope table says Active mode NONE but the ledger has an ACTIVE lease."** That lease is optimistic. Optimistic winners never become the scope holder, and `assignActiveHolder()` can only write `"PESSIMISTIC"` (`src/repositories/lockScopeRepository.ts:107`).
