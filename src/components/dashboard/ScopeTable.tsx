"use client";

import { DashboardSnapshot } from "@/types/lock";

export function ScopeTable({ scopes }: Pick<DashboardSnapshot, "scopes">) {
  return (
    <section className="rounded-[2rem] border border-ink/10 bg-white/90 p-6 shadow-panel">
      <div className="mb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate">
          Scope registry
        </p>
        <h2 className="mt-2 font-display text-2xl text-ink">Current coordination targets</h2>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="text-slate">
            <tr>
              <th className="pb-3 pr-4">Scope</th>
              <th className="pb-3 pr-4">Version</th>
              <th className="pb-3 pr-4">Active mode</th>
              <th className="pb-3">Active owner</th>
            </tr>
          </thead>
          <tbody>
            {scopes.map((scope) => (
              <tr key={scope.id} className="border-t border-ink/10">
                <td className="py-4 pr-4">
                  <p className="font-semibold text-ink">{scope.displayName}</p>
                  <p className="text-xs uppercase tracking-[0.2em] text-slate">
                    {scope.scopeType}:{scope.scopeKey}
                  </p>
                </td>
                <td className="py-4 pr-4 text-ink">{scope.version}</td>
                <td className="py-4 pr-4 text-ink">{scope.activeMode ?? "NONE"}</td>
                <td className="py-4 text-ink">{scope.activeOwnerUserId ?? "n/a"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
