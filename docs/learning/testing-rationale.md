# Testing Rationale

## `tests/integration/expireStaleRoute.test.ts` - `rejects a viewer calling the stale-lock sweeper`
This is the right kind of integration test for an operational endpoint: it proves the request is rejected before the sweeper service runs. In production, this protects against a common oversight where a maintenance endpoint is added quickly and left under-protected because "only the dashboard uses it."

A fuller production suite would also verify that an admin receives `200`, that the response shape includes `expiredCount`, and that repeated sweeps are idempotent under concurrent execution.

## `tests/unit/lockSchemas.test.ts` - `rejects optimistic lock requests without an expected version`
This test is worth keeping because optimistic concurrency fails quietly when validation is weak. If the API accepted an optimistic request without `expectedVersion`, the service would either guess or reject too late, and both outcomes create confusing operator behavior.

A fuller production suite would test other boundary values too: maximum TTL, invalid fallback strategy, and the query-string parsing path used by `listLocksQuerySchema`.

## `tests/unit/lockCoordinatorService.test.ts` - `rejects an invalid status transition when the lease is already released`
This is a classic state-machine guard test. Production incidents often start with duplicate retries or double-clicks, and if the service silently accepts a second release, the scope row and audit trail can drift apart.

A fuller production suite would exercise transaction-level behavior too: releasing while a stale sweep runs, renewing immediately before expiry, and confirming that only the current active holder clears the scope row.

## `tests/unit/dashboardService.test.ts` - `filters lock visibility to the current viewer's ownership boundary`
This test is guarding against a data leak, not a UI bug. The important behavior is that the service sends the owner filter into the repository query, which means another user's data is not fetched for the viewer in the first place.

A fuller production suite would hit the `/api/locks` route end-to-end with seeded rows for multiple users and assert that admins/operators receive the full set while viewers only receive their own leases and related events.

## What each test actually proves (and what it does not)

### `tests/integration/expireStaleRoute.test.ts:22-39`
- Proves: when `requireSession` returns a viewer, `POST /api/locks/expire-stale` returns 403 with `error.code === "FORBIDDEN"` and never calls the service. It exercises the real route, the real `assertPermission()`, and the real `toErrorResponse()`.
- Does not prove: anything about real session resolution. `requireSession` is replaced by a mock (`:9-11`). The path that matters most for this endpoint — no header, no cookie → `"user-admin"` (`src/lib/auth/session.ts:19`, `:26`) — is invisible to it. Despite the folder name, nothing here touches a database.

### `tests/unit/lockSchemas.test.ts:6-19`
- Proves: `acquireLockSchema` rejects `OPTIMISTIC` without `expectedVersion`.
- Does not prove: the service-side duplicate of that rule (`src/services/lockCoordinatorService.ts:168-174`), or the HTTP shape. This project *does* map `ZodError` to 400 (`src/lib/http/responses.ts:34-45`), so a route-level test would be cheap and would pass.

### `tests/unit/lockCoordinatorService.test.ts:43-71`
- Proves: `releaseLock()` rejects a lease whose pre-loaded status is `RELEASED` with `409 LOCK_NOT_ACTIVE`, before opening a transaction.
- Does not prove: anything inside the transaction. `transactionMock` (`:10`, `:12-16`) is never given an implementation and `lockScopeRow` is a bare `vi.fn()` (`:23`), so the in-transaction re-check, the holder comparison, and the audit write are untested. The test session is a viewer releasing her own lease, so the ownership branch is exercised only in the permissive direction.

### `tests/unit/dashboardService.test.ts:32-56`
- Proves: for a viewer, `getDashboardSnapshot()` passes `ownerUserId: "user-viewer"` to `listVisibleLocks`, `listScopes`, and `listRecentSimulationRuns`.
- Does not prove: what those repository queries return. In particular, the `listScopes` `OR` clause (`src/repositories/lockScopeRepository.ts:129-143`) that exposes the current holder of any scope the viewer once touched is outside the test's reach because the repository is mocked. It also does not assert the `listRecentEvents(30, ownerFilter)` call (`src/services/dashboardService.ts:35`).

## Coverage map

| Behaviour | Source | Repo test? | Scratch check? |
| --- | --- | --- | --- |
| Viewer blocked from sweep | `src/app/api/locks/expire-stale/route.ts:22` | yes (mocked session) | L2 (matrix) |
| Anonymous = admin | `src/lib/auth/session.ts:19-26` | no | L1 |
| Optimistic needs `expectedVersion` | `src/lib/validation/lockSchemas.ts:38-46` | yes | no |
| Double release rejected | `src/services/lockCoordinatorService.ts:373-375` | yes | no |
| Operator may release others' leases | `src/lib/auth/permissions.ts:43` | no | L3, L4 |
| Pessimistic exclusion under row lock | `src/services/lockCoordinatorService.ts:98-157` | no | L5 (serialized model) |
| Optimistic winner not a holder | `:167-258` | no | L6, L7, L8 |
| Takeover leaves old lease `ACTIVE`; flat `grantedVersion` | `:159-165`, `:268` | no | L9 |
| Release ignores expiry; renew does not | `:364-408`, `:318-334` | no | L10, L11 |
| Token never verified | `:304`, `:364` | no | L12 |
| Sweep idempotent | `:414-454` | no | L13 |
| Simulation plan / repeated optimistic run | `src/services/simulationService.ts:59-82` | no | L14, L15 |
| Viewer visibility filter passed to repos | `src/services/dashboardService.ts:25-37` | yes | no |
| Real `FOR UPDATE` behaviour | `src/repositories/lockScopeRepository.ts:59-78` | no | no (needs PostgreSQL) |

The scratch checks ran with `node --test` against a type-stripped transcription of the decision logic with an in-memory store (details and limits in `docs/learning/guided-reading-path.md`). 15 of 15 pass. The repository's own vitest suite was not run during this pass; no dependencies are installed.

## Tests worth adding next (in priority order)

1. **Database-backed concurrency test.** Against a disposable PostgreSQL, fire N concurrent pessimistic `acquireLock()` calls on one existing scope and assert exactly one `ACTIVE` lease and N-1 `FAILED`. This is the only way to test the claim the whole project rests on (`FOR UPDATE` at `src/repositories/lockScopeRepository.ts:74`). Repeat on a brand-new scope to discover how `ensureScope()` behaves under a concurrent first insert.
2. **Takeover closes the old lease.** Mock-based: `lockScopeRow` returns a scope whose holder expired a second ago; assert `markLeaseExpired` is called for the old lease. Fails today.
3. **Operator cannot release another user's lease.** Assert `FORBIDDEN`; fails today by design. Decide the rule, then pin it.
4. **Anonymous request is not admin.** Route test without mocking `requireSession`, no header, no cookie → expect 401 or 403 on the sweeper. Fails today (it would reach the service). Note that `cookies()` from `next/headers` needs a request scope, so this test may need the Next.js request context or a mock of `next/headers` rather than of the session module.
5. **Release of an expired lease.** Decide whether it should be `409 LOCK_EXPIRED` (consistent with renew) and pin it.
6. **Renew re-check uses a fresh clock.** Mock `lockScopeRow` to resolve after the lease's expiry and assert renew fails. Fails today because `now` is captured at `src/services/lockCoordinatorService.ts:317`.
