import { DashboardShell } from "@/components/dashboard/DashboardShell";

export default function DashboardPage() {
  return (
    <main className="mx-auto max-w-7xl px-6 py-12">
      <div className="mb-8 max-w-3xl">
        <p className="text-sm font-semibold uppercase tracking-[0.3em] text-slate">
          Operational dashboard
        </p>
        <h1 className="mt-4 font-display text-5xl leading-tight text-ink">
          Observe leases, conflicts, renewals, and stale lock cleanup in one place.
        </h1>
        <p className="mt-4 text-lg leading-8 text-slate">
          The dashboard reads from the same service layer the API uses, so every action you take
          exercises the real coordination logic instead of a mocked frontend demo.
        </p>
      </div>
      <DashboardShell />
    </main>
  );
}
