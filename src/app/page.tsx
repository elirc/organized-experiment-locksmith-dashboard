import Link from "next/link";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center gap-8 px-6 py-16">
      <div className="max-w-3xl space-y-4">
        <p className="text-sm font-semibold uppercase tracking-[0.3em] text-slate">
          Distributed Coordination System
        </p>
        <h1 className="font-display text-5xl leading-tight text-ink">
          Learn locking, leases, and race-condition control in one realistic app.
        </h1>
        <p className="max-w-2xl text-lg leading-8 text-slate">
          Locksmith demonstrates pessimistic leases, optimistic version checks, stale-lock cleanup,
          RBAC-protected APIs, and a dashboard that makes concurrent behavior visible.
        </p>
      </div>
      <div className="flex flex-wrap gap-4">
        <Link
          className="rounded-full bg-ink px-6 py-3 text-sm font-semibold text-white shadow-panel transition hover:-translate-y-0.5"
          href="/dashboard"
        >
          Open dashboard
        </Link>
        <p className="rounded-full border border-ink/20 bg-white px-6 py-3 text-sm font-semibold text-ink">
          Dashboard + docs in the repository show the full request flow.
        </p>
      </div>
    </main>
  );
}
