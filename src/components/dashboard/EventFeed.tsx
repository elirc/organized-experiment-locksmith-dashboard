"use client";

import { DashboardSnapshot } from "@/types/lock";

export function EventFeed({ events }: Pick<DashboardSnapshot, "events">) {
  return (
    <section className="rounded-[2rem] border border-ink/10 bg-white/90 p-6 shadow-panel">
      <div className="mb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate">
          Audit stream
        </p>
        <h2 className="mt-2 font-display text-2xl text-ink">Recent lock events</h2>
      </div>
      <div className="space-y-3">
        {events.map((event) => (
          <article key={event.id} className="rounded-2xl bg-mist px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-ink">{event.eventType}</p>
              <p className="text-xs text-slate">
                {new Date(event.createdAt).toLocaleTimeString()}
              </p>
            </div>
            <p className="mt-1 text-sm text-slate">{event.message}</p>
            <p className="mt-2 text-xs uppercase tracking-[0.2em] text-slate">
              Actor: {event.actorName ?? "system"}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
