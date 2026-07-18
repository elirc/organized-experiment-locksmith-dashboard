"use client";

import { DashboardSnapshot } from "@/types/lock";

export function SimulationRuns({ simulations }: Pick<DashboardSnapshot, "simulations">) {
  return (
    <section className="rounded-[2rem] border border-ink/10 bg-white/90 p-6 shadow-panel">
      <div className="mb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate">
          Experiment history
        </p>
        <h2 className="mt-2 font-display text-2xl text-ink">Recent simulations</h2>
      </div>
      <div className="space-y-3">
        {simulations.map((run) => (
          <article key={run.id} className="rounded-2xl bg-mist px-4 py-3">
            <p className="text-sm font-semibold text-ink">
              {run.mode} with {run.actorCount} actors
            </p>
            <p className="mt-1 text-sm text-slate">
              {run.successCount} successes / {run.failureCount} failures
            </p>
            <p className="mt-2 text-xs uppercase tracking-[0.2em] text-slate">
              Started {new Date(run.startedAt).toLocaleTimeString()}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
