"use client";

import { demoUsers } from "@/data/demoUsers";
import { SessionUser } from "@/types/lock";

type SessionSwitcherProps = {
  session: SessionUser;
  pending: boolean;
  onSwitch: (userId: string) => Promise<void>;
};

export function SessionSwitcher({ session, pending, onSwitch }: SessionSwitcherProps) {
  return (
    <section className="rounded-[2rem] border border-ink/10 bg-white/90 p-6 shadow-panel">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate">
            Demo session
          </p>
          <h2 className="mt-2 font-display text-2xl text-ink">{session.name}</h2>
          <p className="mt-1 text-sm text-slate">
            Role: <span className="font-semibold text-ink">{session.role}</span>
          </p>
        </div>
        <label className="flex flex-col gap-2 text-sm font-medium text-slate">
          Switch user
          <select
            className="min-w-56 rounded-2xl border border-ink/15 bg-mist px-4 py-3 text-ink"
            value={session.userId}
            disabled={pending}
            onChange={(event) => void onSwitch(event.target.value)}
          >
            {demoUsers.map((user) => (
              <option key={user.userId} value={user.userId}>
                {user.name} ({user.role})
              </option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}
