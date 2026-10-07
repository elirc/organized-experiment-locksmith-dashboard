# Auth And Permissions

## Session flow

Session resolution starts in `src/lib/auth/session.ts` - `getSessionFromRequest()`. That function reads `x-demo-user-id`, then the `demo-user-id` cookie, then falls back to `DEMO_SESSION_USER_ID`. The important security boundary is that the request only supplies a user id; the role comes from `src/data/demoUsers.ts`, not from client-provided JSON.

Routes that require authentication call `src/lib/auth/session.ts` - `requireSession()`. Examples:

- `src/app/api/locks/route.ts` calls `requireSession()` before reading dashboard data.
- `src/app/api/locks/acquire/route.ts` calls `requireSession()` before parsing the acquire body.
- `src/app/api/simulations/run/route.ts` calls `requireSession()` before allowing a simulation run.

## Role enforcement

RBAC rules are centralized in `src/lib/auth/permissions.ts`.

- `assertPermission(session, "locks:view")` is used in `src/app/api/locks/route.ts`.
- `assertPermission(session, "locks:manage")` is used in `src/app/api/locks/acquire/route.ts`, `src/app/api/locks/[lockId]/renew/route.ts`, and `src/app/api/locks/[lockId]/release/route.ts`.
- `assertPermission(session, "locks:expire")` is used in `src/app/api/locks/expire-stale/route.ts`.
- `assertPermission(session, "simulations:run")` is used in `src/app/api/simulations/run/route.ts` and again inside `src/services/simulationService.ts` so the service can defend itself even if another caller reuses it later.

## Ownership checks

Role checks alone are not enough for lock mutation. `src/lib/auth/permissions.ts` - `assertCanManageLease()` adds per-record ownership rules:

- Admins and operators can manage any lease.
- Viewers can only manage their own lease rows.

Read those two bullets carefully, because the first one is the important one. `assertCanManageLease()` (`src/lib/auth/permissions.ts:40-45`) has a single condition: `session.user.role === "VIEWER" && session.user.userId !== ownerUserId` (`:43`). For an `OPERATOR` it never throws. In a lock service, "operators" are the services that take locks, so this rule means any lock-taking service can renew or release any other service's lease. Scratch check L4 (see `docs/learning/guided-reading-path.md`) has an operator release an admin-held pessimistic lease and clear the scope holder. That is a deliberate product rule in this codebase, not an oversight in the check, but it is the opposite of the usual distributed-lock contract ("only the holder may release"). The comment at `src/lib/auth/permissions.ts:41` ("broad operational control stays with admins/operators") states the intent.

That ownership check runs inside `src/services/lockCoordinatorService.ts` in both `renewLock()` and `releaseLock()`, after the lease is loaded from `src/repositories/lockLeaseRepository.ts` - `findLeaseById()`. This placement matters because the service has the actual owner id available; the React UI is not trusted to enforce ownership.

## Data visibility

The project does not include multi-tenancy, but it still has an ownership-based visibility boundary. `src/services/dashboardService.ts` - `getDashboardSnapshot()` computes `ownerFilter` using `canViewAllLocks(session)`. It then passes that filter into `src/repositories/lockScopeRepository.ts` - `listScopes()`, `src/repositories/lockLeaseRepository.ts` - `listVisibleLocks()` and `listRecentEvents()`, plus `src/repositories/simulationRunRepository.ts` - `listRecentSimulationRuns()`. A viewer therefore only receives their own *lease* rows from the database query itself.

Correction: the scope list is not fully isolated. `listScopes()` returns any scope where the viewer is the active owner **or has ever held any lease** (`src/repositories/lockScopeRepository.ts:129-143`), and each returned scope carries `activeOwnerUserId` and `activeLeaseExpiresAt` (`src/services/dashboardService.ts:41-50`), which `ScopeTable` renders (`src/components/dashboard/ScopeTable.tsx:35`). Once a viewer has a lease row on a scope — including a `FAILED` row from a rejected attempt, or a row created in her name by a simulation — she can see who currently holds that scope and until when. The existing test (`tests/unit/dashboardService.test.ts:32-56`) only asserts that the owner filter is *passed* to `listScopes`; it does not exercise the `OR` clause.

## Demo session switching

`src/app/api/session/route.ts` exposes `GET` for reading the current session and `POST` for switching demo users. `POST` validates the request with `src/lib/validation/sessionSchemas.ts` - `switchSessionSchema` and verifies the user id against `src/data/demoUsers.ts` before setting the cookie.

## Multi-tenancy note

Multi-tenancy is not included in this project because the core teaching goal is coordination, not org isolation. To add it later:

- Add `tenantId` to `User`, `LockScope`, `LockLease`, `LockAuditEvent`, and `SimulationRun` in `prisma/schema.prisma`.
- Extend `src/lib/auth/session.ts` so the session carries the active tenant.
- Update `src/services/dashboardService.ts` and all repository queries in `src/repositories/**` to include `tenantId` filters.
- Keep the tenant filter in repositories and services, not only in React components or request query strings.
- Change the compound unique on `LockScope` (`@@unique([scopeType, scopeKey])`, `prisma/schema.prisma:88`) to include `tenantId`, otherwise two tenants locking `RESOURCE:invoice:123` share one scope row and block each other.

## Line-level map of the session chain

1. `src/lib/auth/session.ts:19` — `DEFAULT_DEMO_USER_ID = process.env.DEMO_SESSION_USER_ID ?? "user-admin"`, evaluated once at module load.
2. `src/lib/auth/session.ts:22` — `await cookies()` from `next/headers`.
3. `src/lib/auth/session.ts:23-26` — header, then cookie, then default.
4. `src/lib/auth/session.ts:28` — `demoUserMap.get(userId)` (`src/data/demoUsers.ts:32`). Three users exist: `user-admin` (ADMIN), `user-operator` (OPERATOR), `user-viewer` (VIEWER) (`src/data/demoUsers.ts:14-30`).
5. `src/lib/auth/session.ts:30-32` — unknown id → `null`; `requireSession()` turns that into `401 UNAUTHENTICATED` (`:40-42`).
6. Each route then calls `assertPermission(session, action)` (`src/lib/auth/permissions.ts:30-34`), which throws `403 FORBIDDEN`.
7. `toErrorResponse()` (`src/lib/http/responses.ts:20-56`) serialises `ApiError` with its status.

Note that the role comes from `src/data/demoUsers.ts`, not from the `User` table. The database `User.role` column (`prisma/schema.prisma:60`) is never read. The two sources can disagree and the code will follow the TypeScript constant.

## What this demo auth does NOT protect against

These are statements about the current code. They are reasonable choices for a local learning lab; each would be a vulnerability if copied into production.

### 1. A bare request is the admin

No header + no cookie → `"user-admin"` (`src/lib/auth/session.ts:19`, `:26`). Scratch check L1 confirms the resolution order. Consequences:

- `POST /api/locks/expire-stale` (`src/app/api/locks/expire-stale/route.ts:20-29`) is "admin-only", and a `curl` with no headers is admin.
- `requireSession()` is documented as requiring a session (`src/lib/auth/session.ts:40-42`), but in practice it can only fail for an explicitly wrong id.
- The integration test for the sweeper mocks `requireSession` to return a viewer (`tests/integration/expireStaleRoute.test.ts:9-11`, `:25-31`), so it never exercises the default.

Setting `DEMO_SESSION_USER_ID=user-viewer` in the environment would make the fallback least-privileged without touching code.

### 2. Anyone can become anyone

`POST /api/session` takes `{ userId }`, validates its length (`src/lib/validation/sessionSchemas.ts:14-16`), checks it exists, and sets the `demo-user-id` cookie (`src/app/api/session/route.ts:35-55`). There is no authentication on that endpoint. The cookie is `httpOnly: false` (`:46`), so page scripts can read and overwrite it too. The SENIOR NOTE at `src/lib/auth/session.ts:27` is accurate about what it promises — the client cannot self-assign a *role* — but any client can pick the admin *user*.

### 3. Viewers can take locks

`locks:manage` includes `VIEWER` (`src/lib/auth/permissions.ts:25`), and the acquire route checks only `locks:manage` (`src/app/api/locks/acquire/route.ts:23`). A viewer can create pessimistic leases that block operators. Combined with the ownership rule, an operator can then release them — so the viewer cannot hold anything against an operator's will, but can interfere.

### 4. The simulation acts as other users, including the viewer

`runSimulation()` builds actor sessions from `demoUsers[index % demoUsers.length]` (`src/services/simulationService.ts:59-64`): admin, operator, viewer, admin, operator... The lease rows and audit events created by the run are owned by and attributed to those users, not the requester. The requester appears only in `SimulationRun.requestedByUserId` and the final `SIMULATION_RECORDED` event (`:52-57`, `:112-123`). A viewer — who is forbidden from `simulations:run` (`src/lib/auth/permissions.ts:27`) — ends up owning leases created by someone else's simulation, and then sees those scopes through the `listScopes` `OR` clause described above.

### 5. The lease token is decorative

Acquire returns `token` (`src/services/lockCoordinatorService.ts:250`, `:293`) and the dashboard snapshot includes every visible lease's token (`src/services/dashboardService.ts:53`). Renew and release take only `lockId` (`src/app/api/locks/[lockId]/renew/route.ts:29-30`, `.../release/route.ts:29-30`). Scratch check L12 releases a lease without any token. Because tokens are not checked, publishing them in the dashboard costs nothing today; if they ever become the release credential, `dashboardService.ts:53` becomes a credential leak to every operator.

## Permission matrix as actually enforced

| Action | Route gate | Service gate | VIEWER | OPERATOR | ADMIN |
| --- | --- | --- | --- | --- | --- |
| `GET /api/session` | none | — | yes | yes | yes |
| `POST /api/session` (switch user) | none | — | yes (to anyone) | yes | yes |
| `GET /api/locks` | `locks:view` | owner filter unless `locks:view:all` | own leases + scopes they touched | all | all |
| `POST /api/locks/acquire` | `locks:manage` | none | yes | yes | yes |
| Renew/release own lease | `locks:manage` | `assertCanManageLease` | yes | yes | yes |
| Renew/release another user's lease | `locks:manage` | `assertCanManageLease` | 403 | **yes** | yes |
| `POST /api/locks/expire-stale` | `locks:expire` | none | 403 | 403 | yes (and the default identity) |
| `POST /api/simulations/run` | `simulations:run` | `simulations:run` again (`src/services/simulationService.ts:42`) | 403 | yes | yes |

## Exercises

**Goal:** Make the default identity least-privileged. **Check:** Start the app with `DEMO_SESSION_USER_ID=user-viewer`, clear the `demo-user-id` cookie, and confirm `POST /api/locks/expire-stale` returns 403 while the dashboard still loads.

**Goal:** Restrict release to the holder. **Check:** Change `assertCanManageLease()` so that only the owner or an `ADMIN` passes, then add a unit test next to `tests/unit/lockCoordinatorService.test.ts` where an operator releasing an admin's `ACTIVE` lease rejects with `FORBIDDEN`. (Today the same test would resolve.)

**Goal:** Close the scope-owner leak. **Check:** For non-`locks:view:all` sessions, null out `activeOwnerUserId` in the scope mapping at `src/services/dashboardService.ts:41-50` unless it equals the caller, and assert that in `tests/unit/dashboardService.test.ts` by returning a scope row owned by someone else from `listScopesMock`.

**Goal:** Require the token. **Check:** Add `token` to `releaseLockSchema` (`src/lib/validation/lockSchemas.ts:52-54`), compare it inside the release transaction, and confirm scratch scenario L12 would now fail.
