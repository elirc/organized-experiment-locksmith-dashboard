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
