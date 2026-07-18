# Domain Model

```mermaid
erDiagram
  User ||--o{ LockLease : owns
  User ||--o{ LockAuditEvent : acts_in
  User ||--o{ SimulationRun : requests
  LockScope ||--o{ LockLease : tracks
  LockScope ||--o{ LockAuditEvent : emits
  LockScope ||--o{ SimulationRun : simulates
  LockLease ||--o{ LockAuditEvent : logs
  LockScope ||--o| LockLease : active_pessimistic_holder
```

## Entities

### User
- Schema/model file: `prisma/schema.prisma` - `model User`
- Primary service owner: `src/lib/auth/session.ts` - `getSessionFromRequest()`
- Role in the system: carries the RBAC identity used by routes and services.

### LockScope
- Schema/model file: `prisma/schema.prisma` - `model LockScope`
- Primary service owner: `src/services/lockCoordinatorService.ts` - `acquireLock()`
- Role in the system: represents a scoped coordination target such as `RESOURCE:invoice:123` or `JOB:nightly-reconciliation`.
- Why it exists separately from leases: `LockScope.version` supports optimistic concurrency, while `activeLeaseId` and `activeLeaseExpiresAt` track the current pessimistic holder.

### LockLease
- Schema/model file: `prisma/schema.prisma` - `model LockLease`
- Primary service owner: `src/services/lockCoordinatorService.ts` - `acquireLock()`, `renewLock()`, `releaseLock()`
- Role in the system: stores each acquisition attempt and its lifecycle state (`ACTIVE`, `RELEASED`, `EXPIRED`, `FAILED`).

### LockAuditEvent
- Schema/model file: `prisma/schema.prisma` - `model LockAuditEvent`
- Primary service owner: `src/repositories/lockLeaseRepository.ts` - `createAuditEvent()`
- Role in the system: keeps a readable event history for the dashboard and for debugging race conditions later.

### SimulationRun
- Schema/model file: `prisma/schema.prisma` - `model SimulationRun`
- Primary service owner: `src/services/simulationService.ts` - `runSimulation()`
- Role in the system: records the outcome of concurrency experiments so they can be compared over time in the dashboard.

## Relationship notes

- `LockScope.activeLeaseId` points at the current pessimistic holder only. The active scope row is updated in `src/repositories/lockScopeRepository.ts` - `assignActiveHolder()`.
- Optimistic coordination does not store its winner on the scope row as the active holder. Instead, `src/services/lockCoordinatorService.ts` - `acquireLock()` checks `LockScope.version`, increments it, and records the winning `LockLease`.
- Audit history is append-only through `src/repositories/lockLeaseRepository.ts` - `createAuditEvent()`, even when a request fails to acquire a lock. That is why failed acquisitions still create `LockLease` rows with `status: "FAILED"`.
