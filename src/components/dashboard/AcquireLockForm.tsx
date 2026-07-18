"use client";

import { useState } from "react";

import { FallbackStrategy, LockMode, ScopeType } from "@/types/lock";

type AcquireLockFormProps = {
  pending: boolean;
  onSubmit: (payload: {
    scopeType: ScopeType;
    scopeKey: string;
    displayName: string;
    mode: LockMode;
    ttlSeconds: number;
    fallbackStrategy: FallbackStrategy;
    expectedVersion?: number;
  }) => Promise<void>;
};

export function AcquireLockForm({ pending, onSubmit }: AcquireLockFormProps) {
  const [scopeType, setScopeType] = useState<ScopeType>("RESOURCE");
  const [scopeKey, setScopeKey] = useState("invoice:demo-42");
  const [displayName, setDisplayName] = useState("Invoice #demo-42");
  const [mode, setMode] = useState<LockMode>("PESSIMISTIC");
  const [ttlSeconds, setTtlSeconds] = useState(30);
  const [fallbackStrategy, setFallbackStrategy] =
    useState<FallbackStrategy>("QUEUE_RETRY");
  const [expectedVersion, setExpectedVersion] = useState(0);

  return (
    <section className="rounded-[2rem] border border-ink/10 bg-white/90 p-6 shadow-panel">
      <div className="mb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate">
          Acquire lease
        </p>
        <h2 className="mt-2 font-display text-2xl text-ink">Lock a scoped target</h2>
      </div>
      <form
        className="grid gap-4 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          void onSubmit({
            scopeType,
            scopeKey,
            displayName,
            mode,
            ttlSeconds,
            fallbackStrategy,
            ...(mode === "OPTIMISTIC" ? { expectedVersion } : {})
          });
        }}
      >
        <label className="flex flex-col gap-2 text-sm font-medium text-slate">
          Scope type
          <select
            className="rounded-2xl border border-ink/15 bg-mist px-4 py-3 text-ink"
            value={scopeType}
            onChange={(event) => setScopeType(event.target.value as ScopeType)}
          >
            <option value="RESOURCE">RESOURCE</option>
            <option value="USER">USER</option>
            <option value="JOB">JOB</option>
          </select>
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-slate">
          Lock mode
          <select
            className="rounded-2xl border border-ink/15 bg-mist px-4 py-3 text-ink"
            value={mode}
            onChange={(event) => setMode(event.target.value as LockMode)}
          >
            <option value="PESSIMISTIC">PESSIMISTIC</option>
            <option value="OPTIMISTIC">OPTIMISTIC</option>
          </select>
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-slate">
          Scope key
          <input
            className="rounded-2xl border border-ink/15 bg-mist px-4 py-3 text-ink"
            value={scopeKey}
            onChange={(event) => setScopeKey(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-slate">
          Display name
          <input
            className="rounded-2xl border border-ink/15 bg-mist px-4 py-3 text-ink"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-slate">
          TTL seconds
          <input
            className="rounded-2xl border border-ink/15 bg-mist px-4 py-3 text-ink"
            min={5}
            max={600}
            type="number"
            value={ttlSeconds}
            onChange={(event) => setTtlSeconds(Number(event.target.value))}
          />
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-slate">
          Fallback strategy
          <select
            className="rounded-2xl border border-ink/15 bg-mist px-4 py-3 text-ink"
            value={fallbackStrategy}
            onChange={(event) => setFallbackStrategy(event.target.value as FallbackStrategy)}
          >
            <option value="QUEUE_RETRY">QUEUE_RETRY</option>
            <option value="RETURN_CONFLICT">RETURN_CONFLICT</option>
            <option value="READ_ONLY_SNAPSHOT">READ_ONLY_SNAPSHOT</option>
          </select>
        </label>
        {mode === "OPTIMISTIC" ? (
          <label className="flex flex-col gap-2 text-sm font-medium text-slate">
            Expected version
            <input
              className="rounded-2xl border border-ink/15 bg-mist px-4 py-3 text-ink"
              min={0}
              type="number"
              value={expectedVersion}
              onChange={(event) => setExpectedVersion(Number(event.target.value))}
            />
          </label>
        ) : null}
        <button
          className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white transition hover:-translate-y-0.5 disabled:opacity-60"
          disabled={pending}
          type="submit"
        >
          {pending ? "Submitting..." : "Acquire lock"}
        </button>
      </form>
    </section>
  );
}
