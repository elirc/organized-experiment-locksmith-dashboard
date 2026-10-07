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

Clarification of that last bullet: the two facts are independent. Failed attempts create `FAILED` lease rows because `acquireLock()` explicitly calls `createLease(..., status: "FAILED")` on both rejection paths (`src/services/lockCoordinatorService.ts:110-120`, `:177-187`), so the audit events have a `lockId` to point at. "Append-only" is also only a convention: nothing in the schema or repository prevents updates or deletes of `LockAuditEvent` rows; the repository simply exposes no update function.

## Scope row vs. lease row: who owns which truth

The central design idea is two tables with different jobs:

- `LockScope` (`prisma/schema.prisma:67-90`) — one row per `(scopeType, scopeKey)` (`:88`). It is the **row that gets locked** (`FOR UPDATE`, `src/repositories/lockScopeRepository.ts:74`) and it carries the **current pessimistic holder** (`activeLeaseId`, `activeOwnerUserId`, `activeMode`, `activeLeaseExpiresAt`, `:74-77`) plus the **optimistic version** (`:72`).
- `LockLease` (`prisma/schema.prisma:92-119`) — one row per **attempt**, successful or not. It carries the owner, mode, status, expiry, token, and the version numbers involved.

The invariant the code tries to keep: *if `LockScope.activeLeaseId` is set and `activeLeaseExpiresAt > now`, that lease is the only valid pessimistic holder of the scope.* The checks below show where that invariant is maintained and where the two tables drift apart.

### Field-by-field: `LockScope`

| Field | Written by | Read by | Notes |
| --- | --- | --- | --- |
| `version` | `incrementScopeVersion()` — optimistic success only (`src/repositories/lockScopeRepository.ts:115-125`, called at `src/services/lockCoordinatorService.ts:223`) | optimistic compare (`:176`), pessimistic `grantedVersion` (`:268`) | Pessimistic acquire, renew, release and sweep never change it. |
| `activeLeaseId` | `assignActiveHolder()` (pessimistic acquire `:272-277`, renew `:341-346`); `clearActiveHolder()` (takeover `:164`, release `:390`, sweep `:434`) | acquire decision (`:104-107`), renew/release/sweep holder checks | `@unique` (`prisma/schema.prisma:74`): a lease can be active holder of at most one scope. |
| `activeMode` | `assignActiveHolder()` hard-codes `"PESSIMISTIC"` (`src/repositories/lockScopeRepository.ts:107`) | dashboard | Can never be `OPTIMISTIC` — the column exists, the value is unreachable. `ScopeTable` shows `NONE` while an optimistic lease is active (`src/components/dashboard/ScopeTable.tsx:34`). |
| `activeLeaseExpiresAt` | as `activeLeaseId` | acquire decision | Compared with the app server clock (`src/services/lockCoordinatorService.ts:107`, `:162`). |
| `displayName`, `metadata` | `ensureScope()` update branch — **every** acquire overwrites them (`src/repositories/lockScopeRepository.ts:46-49`) | dashboard | The last caller's label wins, even if its acquire is rejected — and the overwrite commits, because a rejection *returns* rather than throws. |
| `lastTransitionAt` | holder changes and version increments | nobody | `listScopes()` orders by `updatedAt`, not by this (`:145`), despite the comment at `:109`. |

### Field-by-field: `LockLease`

| Field | Written by | Read by | Notes |
| --- | --- | --- | --- |
| `token` | `crypto.randomUUID()` on create (`src/repositories/lockLeaseRepository.ts:43`) | returned by acquire, shown in dashboard | Never checked by renew/release. `@unique` (`prisma/schema.prisma:94`). |
| `status` | create (`ACTIVE`/`FAILED`), `markLeaseReleased`, `markLeaseExpired` | renew/release/sweep guards, dashboard filter | `ACTIVE` is not cleared when another caller takes over an expired scope (see "Drift" below). |
| `expectedVersion` | acquire input, both modes | nobody | Stored for pessimistic leases too, where it means nothing. |
| `grantedVersion` | optimistic: post-increment version (`:232`); pessimistic: current version (`:268`) | dashboard | Not monotonic across pessimistic holders (scratch check L9). |
| `expiresAt` | create, `renewLease()` | renew (`:318`, `:332`), sweep (`src/repositories/lockLeaseRepository.ts:167-169`) | Renew *replaces* it with `now + ttl` (`src/services/lockCoordinatorService.ts:336`); a shorter TTL shortens the lease. |
| `releasedAt` | `markLeaseReleased()` and also `markLeaseExpired()` (`src/repositories/lockLeaseRepository.ts:81`) | nobody | Expired leases get a `releasedAt` timestamp; the name is misleading. |
| `renewedAt` | `renewLease()` | dashboard | |
| `failureReason` | rejection paths | nobody in the UI | The `LockTable` does not show it. |
| `fallbackStrategy` | acquire input | dashboard | Stored and echoed; nothing queues or retries (`buildFallback()` only builds a message, `src/services/lockCoordinatorService.ts:52-74`). |

## Lease state machine as implemented

```mermaid
stateDiagram-v2
  [*] --> FAILED: acquire rejected (active pessimistic holder, or version mismatch)
  [*] --> ACTIVE: acquire succeeded
  ACTIVE --> RELEASED: releaseLock (owner, operator, or admin; no expiry check)
  ACTIVE --> ACTIVE: renewLock (only while expiresAt > now)
  ACTIVE --> EXPIRED: expireStaleLocks (admin sweep, expiresAt <= now)
```

There is no transition out of `RELEASED`, `EXPIRED`, or `FAILED`; a new attempt always creates a new lease row. That is cleaner than reusing one row per scope, because lease identity is stable and a stale holder's `lockId` can never point at a newer holder's lease.

## Drift between the two tables

These are states the data can reach. Each was reproduced by a scratch check that transcribes the decision logic with an in-memory store (method in `docs/learning/guided-reading-path.md`).

1. **Two `ACTIVE` leases, one scope — optimistic + pessimistic (L6).** Optimistic success increments `version` and creates an `ACTIVE` lease but never calls `assignActiveHolder()`. A later pessimistic caller sees no active holder and succeeds. Both rows are `ACTIVE`.
2. **Two `ACTIVE` leases, one scope — takeover (L9).** When a pessimistic holder's lease expires and another caller acquires, `acquireLock()` calls `clearActiveHolder()` (`src/services/lockCoordinatorService.ts:159-165`) but does not mark the old lease row `EXPIRED`. Until an admin sweeps, the old lease is still `ACTIVE` and the dashboard ledger lists two active holders.
3. **Stale holder release succeeds (L10).** The old holder from (2) can still call release: `releaseLock()` checks `status === "ACTIVE"` but never `expiresAt` (`:373-385`). The scope holder is left alone because `activeLeaseId` no longer matches (`:389`), so no damage is done to the new holder — but the audit log records a successful `RELEASED` for a lease that had already lost the scope.
4. **Same `grantedVersion` for different holders (L9).** Both pessimistic holders in (2) received `grantedVersion: 0`. Anything downstream that used `grantedVersion` as a fencing number could not tell them apart.

## Exercises

**Goal:** Make takeover close the old lease. **Check:** In the takeover branch (`src/services/lockCoordinatorService.ts:159-165`), call `markLeaseExpired(tx, lockedScope.activeLeaseId)` and write an `EXPIRED` audit event before `clearActiveHolder()`. Re-run the L9 scenario: exactly one `ACTIVE` lease should remain.

**Goal:** Give pessimistic holders a fencing number. **Check:** Call `incrementScopeVersion()` in the pessimistic branch before `createLease()` and use the returned version as `grantedVersion`. Two successive holders must now receive strictly increasing values. Note that this also invalidates any optimistic caller holding the old version, which is arguably correct.

**Goal:** Decide whether optimistic leases are holders. **Check:** Either call `assignActiveHolder()` with `activeMode: "OPTIMISTIC"` for optimistic winners (and make `assignActiveHolder()` accept a mode instead of hard-coding it at `src/repositories/lockScopeRepository.ts:107`), or stop creating `ACTIVE` lease rows for them. After either change, the L6 scenario must end with one `ACTIVE` lease.
