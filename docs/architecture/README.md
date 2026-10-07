# Architecture Overview

Locksmith Dashboard is a Next.js application that teaches distributed coordination with a database-backed lock manager, explicit RBAC, and an operational dashboard. The codebase is organized so each layer has a narrow job and real file examples you can trace.

## Top-level folders

- `src/app/`
  App Router pages and REST endpoints live here. Examples: `src/app/dashboard/page.tsx`, `src/app/api/locks/acquire/route.ts`, and `src/app/api/simulations/run/route.ts`.
- `src/components/`
  React UI composition stays here, with the main orchestration container in `src/components/dashboard/DashboardShell.tsx` and presentational widgets like `src/components/dashboard/LockTable.tsx`.
- `src/hooks/`
  Browser-side data access and mutation wiring live in `src/hooks/useLockDashboard.ts`.
- `src/lib/`
  Cross-cutting boundaries live here:
  `src/lib/auth/session.ts` resolves the current user.
  `src/lib/auth/permissions.ts` enforces RBAC.
  `src/lib/validation/lockSchemas.ts` and `src/lib/validation/simulationSchemas.ts` enforce request shapes.
  `src/lib/http/responses.ts` standardizes API responses.
  `src/lib/db/prisma.ts` owns Prisma client creation.
- `src/services/`
  Business logic lives here. `src/services/lockCoordinatorService.ts` owns acquisition, renewal, release, and stale expiry. `src/services/dashboardService.ts` builds role-aware dashboard data. `src/services/simulationService.ts` runs concurrency simulations.
- `src/repositories/`
  Database access is isolated here. `src/repositories/lockScopeRepository.ts` handles row-level scope locking and version state. `src/repositories/lockLeaseRepository.ts` writes lease rows and audit events. `src/repositories/simulationRunRepository.ts` stores simulation history.
- `src/data/`
  Demo-only seed-like constants live here, such as `src/data/demoUsers.ts`.
- `prisma/`
  `prisma/schema.prisma` defines the durable coordination model and its relations.
- `tests/`
  Small but purposeful tests live under `tests/unit/` and `tests/integration/`.
- `docs/`
  Architecture and learning notes are in `docs/architecture/` and `docs/learning/`.

## Layer relationships

Requests enter through a route like `src/app/api/locks/acquire/route.ts`. The route resolves the session in `src/lib/auth/session.ts`, checks authorization in `src/lib/auth/permissions.ts`, validates input with `src/lib/validation/lockSchemas.ts`, then delegates to `src/services/lockCoordinatorService.ts`. That service calls repositories such as `src/repositories/lockScopeRepository.ts` and `src/repositories/lockLeaseRepository.ts`, which in turn use `src/lib/db/prisma.ts`.

The React dashboard follows the same boundaries from the browser side. `src/components/dashboard/DashboardShell.tsx` uses `src/hooks/useLockDashboard.ts`, which calls `/api/session`, `/api/locks`, `/api/locks/acquire`, `/api/locks/[lockId]/renew`, `/api/locks/[lockId]/release`, `/api/locks/expire-stale`, and `/api/simulations/run` (`src/hooks/useLockDashboard.ts:25-139`). That means the UI exercises the same auth, validation, and service-layer rules as direct API clients.

## What is real and what is assumed

Every row below was checked against the source.

| Concern | What the code actually does | Evidence |
| --- | --- | --- |
| Persistence | Real Prisma client against PostgreSQL (`DATABASE_URL`). One client per process, cached on `global` outside production. | `src/lib/db/prisma.ts:18-26`, `prisma/schema.prisma:11-14` |
| Schema setup | There is no `prisma/migrations` directory and no seed script. Nothing in the repository inserts `User` rows. | `prisma/` contains only `schema.prisma`; grep for `user.create` / `user.upsert` finds nothing |
| Atomic pessimistic acquire | One `$transaction` per attempt; `SELECT ... FOR UPDATE` on the scope row, then decide. | `src/services/lockCoordinatorService.ts:80`, `:98`; `src/repositories/lockScopeRepository.ts:59-78` |
| Optimistic acquire | Same transaction and row lock, then `version` compare-and-increment. The winner is **not** recorded as the scope's active holder. | `src/services/lockCoordinatorService.ts:167-258` |
| Fencing token | Every lease gets `token: crypto.randomUUID()`; acquire returns it; renew and release never ask for it. | `src/repositories/lockLeaseRepository.ts:43`; `src/services/lockCoordinatorService.ts:304`, `:364` |
| Ownership on renew / release | Only `VIEWER`s are owner-restricted. Any `OPERATOR` (or `ADMIN`) may renew or release any lease. | `src/lib/auth/permissions.ts:40-45` |
| Lease expiry | Checked against the app server clock (`new Date()`) at acquire and renew time. Lease rows only become `EXPIRED` when an admin calls the sweeper. Nothing schedules it. | `src/services/lockCoordinatorService.ts:81`, `:317`, `:410-460`; grep for `setInterval` / `cron` finds nothing |
| Authentication | `x-demo-user-id` header, else `demo-user-id` cookie, else `DEMO_SESSION_USER_ID`, else `"user-admin"`. | `src/lib/auth/session.ts:19`, `:23-26` |
| Error shape | `{ data }` on success, `{ error: { code, message, details } }` on failure; `ZodError` → 400. | `src/lib/http/responses.ts:16-56` |

## Process and database model

- **The lock lives in PostgreSQL, not in the Node process.** Unlike an in-memory lab, two Next.js processes pointed at the same database coordinate correctly for pessimistic leases, because the exclusion comes from the row lock taken by `lockScopeRow()` (`src/repositories/lockScopeRepository.ts:74`) and the decision is made after that lock is held.
- **The Prisma singleton is a connection-pool concern only.** `global.__prisma` (`src/lib/db/prisma.ts:14-26`) prevents hot reload from opening a new pool on every edit. It has no bearing on lock correctness.
- **Every acquire attempt is one database transaction.** `acquireLock()` wraps scope upsert, the `ACQUIRE_REQUESTED` audit row, the row lock, the decision, the lease row, and the outcome audit rows in a single `db.$transaction` (`src/services/lockCoordinatorService.ts:80-301`). If anything throws (for example `EXPECTED_VERSION_REQUIRED` at `:169-173`), every row written so far in that attempt, including the `ACQUIRE_REQUESTED` event, is rolled back.
- **Renew and release are split across two phases.** They read the lease with the global client outside any transaction (`findLeaseById()`, `src/repositories/lockLeaseRepository.ts:86-94`), run the ownership and status checks, and only then open a transaction that re-reads and re-checks (`src/services/lockCoordinatorService.ts:322-334`, `:377-385`). The re-check is what makes them safe against a concurrent release or sweep.
- **Clock source.** All expiry decisions compare database-stored timestamps with the *app server's* clock. With several app servers, clock skew between them decides who thinks a lease has expired. The database's own `now()` is never used.

## Where the layers leak (verified)

- **Ownership is role-based, not owner-based, for operators.** `assertCanManageLease()` throws only when `role === "VIEWER"` and the caller is not the owner (`src/lib/auth/permissions.ts:43`). The docs in `docs/architecture/auth-and-permissions.md` state this as a feature ("Admins and operators can manage any lease"); for a distributed lock it means any operator-role service can release another service's lease. Scratch check L4 confirms it.
- **Unauthenticated means admin.** With no header and no cookie, `getSessionFromRequest()` resolves `"user-admin"` (`src/lib/auth/session.ts:19`, `:26`). `requireSession()` (`:37-45`) therefore never returns 401 for a bare request, and the admin-only sweeper (`src/app/api/locks/expire-stale/route.ts:22`) accepts a plain `curl -X POST`.
- **Optimistic and pessimistic leases do not exclude each other symmetrically.** A live pessimistic holder blocks optimistic acquirers (the `activeLeaseStillValid` check at `src/services/lockCoordinatorService.ts:104-157` runs before the mode branch). An optimistic winner never becomes the scope's active holder (no `assignActiveHolder` call in `:167-258`), so it blocks nobody except optimistic callers with a stale version. Scratch check L6 ends with two `ACTIVE` leases on one scope.
- **`grantedVersion` is not monotonic for pessimistic leases.** Pessimistic acquire records the *current* scope version (`src/services/lockCoordinatorService.ts:268`, `:299`) and never increments it, so successive pessimistic holders receive the same `grantedVersion` (scratch check L9).
- **Conflicts are HTTP 200.** `POST /api/locks/acquire` returns `jsonOk(result)` for both outcomes (`src/app/api/locks/acquire/route.ts:28`); the outcome is in `data.ok` / `data.status`. The dashboard handles that (`src/components/dashboard/DashboardShell.tsx:116-128`), but HTTP-level monitoring will count every conflict as a success.

## How to use the rest of the docs

- `docs/architecture/request-lifecycle.md` — line-referenced traces of acquire (both modes), renew, release, sweep, and the transaction boundaries.
- `docs/architecture/auth-and-permissions.md` — the session chain, the permission matrix as enforced, and what the demo auth does not protect against.
- `docs/architecture/domain-model.md` — scope vs. lease rows, who writes each field, and the lease state machine.
- `docs/learning/guided-reading-path.md` — reading order, the Goal/Check ladder, and the record of which checks were actually run.
