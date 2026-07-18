"use client";

import { DashboardSnapshot, SessionUser } from "@/types/lock";

type LockTableProps = {
  session: SessionUser;
  locks: DashboardSnapshot["locks"];
  onRenew: (lockId: string) => Promise<void>;
  onRelease: (lockId: string) => Promise<void>;
};

export function LockTable({ session, locks, onRenew, onRelease }: LockTableProps) {
  return (
    <section className="rounded-[2rem] border border-ink/10 bg-white/90 p-6 shadow-panel">
      <div className="mb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate">
          Lease ledger
        </p>
        <h2 className="mt-2 font-display text-2xl text-ink">Observed locks</h2>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="text-slate">
            <tr>
              <th className="pb-3 pr-4">Target</th>
              <th className="pb-3 pr-4">Owner</th>
              <th className="pb-3 pr-4">Mode</th>
              <th className="pb-3 pr-4">Status</th>
              <th className="pb-3 pr-4">Expires</th>
              <th className="pb-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {locks.map((lock) => {
              const canManage =
                session.role !== "VIEWER" || session.userId === lock.ownerUserId;

              return (
                <tr key={lock.id} className="border-t border-ink/10">
                  <td className="py-4 pr-4">
                    <p className="font-semibold text-ink">{lock.displayName}</p>
                    <p className="text-xs uppercase tracking-[0.2em] text-slate">
                      {lock.scopeType}:{lock.scopeKey}
                    </p>
                  </td>
                  <td className="py-4 pr-4 text-ink">{lock.ownerName}</td>
                  <td className="py-4 pr-4 text-ink">{lock.mode}</td>
                  <td className="py-4 pr-4 text-ink">{lock.status}</td>
                  <td className="py-4 pr-4 text-ink">
                    {new Date(lock.expiresAt).toLocaleTimeString()}
                  </td>
                  <td className="py-4">
                    {lock.status === "ACTIVE" && canManage ? (
                      <div className="flex flex-wrap gap-2">
                        <button
                          className="rounded-full border border-ink/15 px-3 py-1.5 text-xs font-semibold text-ink"
                          onClick={() => void onRenew(lock.id)}
                          type="button"
                        >
                          Renew +30s
                        </button>
                        <button
                          className="rounded-full border border-ember/30 px-3 py-1.5 text-xs font-semibold text-ember"
                          onClick={() => void onRelease(lock.id)}
                          type="button"
                        >
                          Release
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-slate">No action</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
