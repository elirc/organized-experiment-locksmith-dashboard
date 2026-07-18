"use client";

import { useState } from "react";

import { LockMode, ScopeType } from "@/types/lock";

type SimulationPanelProps = {
  pending: boolean;
  canRun: boolean;
  onSubmit: (payload: {
    scopeType: ScopeType;
    scopeKey: string;
    displayName: string;
    mode: LockMode;
    actorCount: number;
    ttlSeconds: number;
    jitterMs: number;
    holdMs: number;
    fallbackStrategy: "QUEUE_RETRY";
    expectedVersion?: number;
  }) => Promise<void>;
};

export function SimulationPanel({ pending, canRun, onSubmit }: SimulationPanelProps) {
  const [mode, setMode] = useState<LockMode>("PESSIMISTIC");
  const [actorCount, setActorCount] = useState(5);
  const [ttlSeconds, setTtlSeconds] = useState(20);
  const [jitterMs, setJitterMs] = useState(250);
  const [holdMs, setHoldMs] = useState(200);
  const [expectedVersion, setExpectedVersion] = useState(0);

  return (
    <section className="rounded-[2rem] border border-ink/10 bg-white/90 p-6 shadow-panel">
      <div className="mb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate">
          Concurrency lab
        </p>
        <h2 className="mt-2 font-display text-2xl text-ink">Simulate contention</h2>
        <p className="mt-2 text-sm leading-6 text-slate">
          This runs concurrent acquisition attempts against the same scope so you can see which
          actors win, conflict, and fall back.
        </p>
      </div>
      <form
        className="grid gap-4 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          void onSubmit({
            scopeType: "JOB",
            scopeKey: "nightly-reconciliation",
            displayName: "Nightly reconciliation job",
            mode,
            actorCount,
            ttlSeconds,
            jitterMs,
            holdMs,
            fallbackStrategy: "QUEUE_RETRY",
            ...(mode === "OPTIMISTIC" ? { expectedVersion } : {})
          });
        }}
      >
        <label className="flex flex-col gap-2 text-sm font-medium text-slate">
          Mode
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
          Actors
          <input
            className="rounded-2xl border border-ink/15 bg-mist px-4 py-3 text-ink"
            min={2}
            max={12}
            type="number"
            value={actorCount}
            onChange={(event) => setActorCount(Number(event.target.value))}
          />
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-slate">
          TTL seconds
          <input
            className="rounded-2xl border border-ink/15 bg-mist px-4 py-3 text-ink"
            min={5}
            max={120}
            type="number"
            value={ttlSeconds}
            onChange={(event) => setTtlSeconds(Number(event.target.value))}
          />
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-slate">
          Jitter ms
          <input
            className="rounded-2xl border border-ink/15 bg-mist px-4 py-3 text-ink"
            min={0}
            max={3000}
            type="number"
            value={jitterMs}
            onChange={(event) => setJitterMs(Number(event.target.value))}
          />
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-slate">
          Hold ms
          <input
            className="rounded-2xl border border-ink/15 bg-mist px-4 py-3 text-ink"
            min={10}
            max={5000}
            type="number"
            value={holdMs}
            onChange={(event) => setHoldMs(Number(event.target.value))}
          />
        </label>
        {mode === "OPTIMISTIC" ? (
          <label className="flex flex-col gap-2 text-sm font-medium text-slate">
            Starting expected version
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
          className="rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-ink transition hover:-translate-y-0.5 disabled:opacity-60"
          disabled={!canRun || pending}
          type="submit"
        >
          {pending ? "Running..." : "Run simulation"}
        </button>
      </form>
      {!canRun ? (
        <p className="mt-3 text-sm text-ember">
          Your current role cannot run simulations. Switch to Admin or Operator.
        </p>
      ) : null}
    </section>
  );
}
