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

The React dashboard follows the same boundaries from the browser side. `src/components/dashboard/DashboardShell.tsx` uses `src/hooks/useLockDashboard.ts`, which calls `/api/session`, `/api/locks`, `/api/locks/acquire`, and `/api/simulations/run`. That means the UI exercises the same auth, validation, and service-layer rules as direct API clients.
