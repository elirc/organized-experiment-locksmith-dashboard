/**
 * What this file does:
 * Orchestrates the dashboard's session switching, query loading, mutations, and operator controls.
 * What calls it:
 * `src/app/dashboard/page.tsx`.
 * What it calls:
 * React Query hooks from `src/hooks/useLockDashboard.ts` and presentational dashboard components.
 * One thing a junior engineer would likely get wrong:
 * Mixing fetch logic into every table and form instead of keeping one top-level container responsible for flow orchestration.
 */

"use client";

import { useState } from "react";

import { AcquireLockForm } from "@/components/dashboard/AcquireLockForm";
import { EventFeed } from "@/components/dashboard/EventFeed";
import { LockTable } from "@/components/dashboard/LockTable";
import { ScopeTable } from "@/components/dashboard/ScopeTable";
import { SessionSwitcher } from "@/components/dashboard/SessionSwitcher";
import { SimulationPanel } from "@/components/dashboard/SimulationPanel";
import { SimulationRuns } from "@/components/dashboard/SimulationRuns";
import {
  useAcquireLockMutation,
  useDashboardQuery,
  useExpireStaleLocksMutation,
  useReleaseLockMutation,
  useRenewLockMutation,
  useRunSimulationMutation,
  useSessionQuery,
  useSwitchSessionMutation
} from "@/hooks/useLockDashboard";

type FlashState = {
  kind: "success" | "warning" | "error";
  message: string;
} | null;

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong.";
}

export function DashboardShell() {
  const [includeHistory, setIncludeHistory] = useState(true);
  const [flash, setFlash] = useState<FlashState>(null);

  const sessionQuery = useSessionQuery();
  const dashboardQuery = useDashboardQuery(includeHistory, 25);
  const switchSession = useSwitchSessionMutation();
  const acquireLock = useAcquireLockMutation();
  const renewLock = useRenewLockMutation();
  const releaseLock = useReleaseLockMutation();
  const expireStaleLocks = useExpireStaleLocksMutation();
  const runSimulation = useRunSimulationMutation();

  const canRunSimulation =
    sessionQuery.data?.role === "ADMIN" || sessionQuery.data?.role === "OPERATOR";

  if (sessionQuery.isError || dashboardQuery.isError) {
    return (
      <div className="rounded-[2rem] border border-red-200 bg-red-50 p-10 text-center text-red-700 shadow-panel">
        {getErrorMessage(sessionQuery.error ?? dashboardQuery.error)}
      </div>
    );
  }

  if (sessionQuery.isLoading || dashboardQuery.isLoading || !sessionQuery.data || !dashboardQuery.data) {
    return (
      <div className="rounded-[2rem] border border-ink/10 bg-white/80 p-10 text-center text-slate shadow-panel">
        Loading dashboard state...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SessionSwitcher
        session={sessionQuery.data}
        pending={switchSession.isPending}
        onSwitch={async (userId) => {
          try {
            await switchSession.mutateAsync(userId);
            setFlash({
              kind: "success",
              message: `Session switched to ${userId}.`
            });
          } catch (error) {
            setFlash({
              kind: "error",
              message: getErrorMessage(error)
            });
          }
        }}
      />

      {flash ? (
        <div
          className={`rounded-2xl px-4 py-3 text-sm font-medium ${
            flash.kind === "success"
              ? "bg-emerald-50 text-emerald-700"
              : flash.kind === "warning"
                ? "bg-amber-50 text-amber-700"
                : "bg-red-50 text-red-700"
          }`}
        >
          {flash.message}
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <AcquireLockForm
          pending={acquireLock.isPending}
          onSubmit={async (payload) => {
            try {
              const result = await acquireLock.mutateAsync(payload);
              setFlash(
                result.ok
                  ? {
                      kind: "success",
                      message: `${result.mode} lock acquired for ${result.scopeType}:${result.scopeKey}.`
                    }
                  : {
                      kind: "warning",
                      message:
                        result.fallback?.message ??
                        `Lock conflict: ${result.conflictReason ?? "unknown"}`
                    }
              );
            } catch (error) {
              setFlash({
                kind: "error",
                message: getErrorMessage(error)
              });
            }
          }}
        />
        <SimulationPanel
          canRun={canRunSimulation}
          pending={runSimulation.isPending}
          onSubmit={async (payload) => {
            try {
              const result = await runSimulation.mutateAsync(payload);
              setFlash({
                kind: "success",
                message: `Simulation finished with ${result.successCount} successes and ${result.failureCount} failures.`
              });
            } catch (error) {
              setFlash({
                kind: "error",
                message: getErrorMessage(error)
              });
            }
          }}
        />
      </div>

      <section className="flex flex-wrap items-center gap-3 rounded-[2rem] border border-ink/10 bg-white/90 p-4 shadow-panel">
        <button
          className={`rounded-full px-4 py-2 text-sm font-semibold ${
            includeHistory ? "bg-ink text-white" : "bg-mist text-ink"
          }`}
          onClick={() => setIncludeHistory((current) => !current)}
          type="button"
        >
          {includeHistory ? "Showing history" : "Showing active only"}
        </button>
        <button
          className="rounded-full border border-ink/15 px-4 py-2 text-sm font-semibold text-ink disabled:opacity-60"
          disabled={sessionQuery.data.role !== "ADMIN" || expireStaleLocks.isPending}
          onClick={async () => {
            try {
              const result = await expireStaleLocks.mutateAsync();
              setFlash({
                kind: "success",
                message: `Expired ${result.expiredCount} stale lock(s).`
              });
            } catch (error) {
              setFlash({
                kind: "error",
                message: getErrorMessage(error)
              });
            }
          }}
          type="button"
        >
          Sweep stale locks
        </button>
        {dashboardQuery.isFetching ? <span className="text-sm text-slate">Refreshing...</span> : null}
      </section>

      <ScopeTable scopes={dashboardQuery.data.scopes} />

      <LockTable
        session={sessionQuery.data}
        locks={dashboardQuery.data.locks}
        onRenew={async (lockId) => {
          try {
            await renewLock.mutateAsync({ lockId, ttlSeconds: 30 });
            setFlash({
              kind: "success",
              message: `Renewed lock ${lockId}.`
            });
          } catch (error) {
            setFlash({
              kind: "error",
              message: getErrorMessage(error)
            });
          }
        }}
        onRelease={async (lockId) => {
          try {
            await releaseLock.mutateAsync({
              lockId,
              reason: "Released from dashboard controls."
            });
            setFlash({
              kind: "success",
              message: `Released lock ${lockId}.`
            });
          } catch (error) {
            setFlash({
              kind: "error",
              message: getErrorMessage(error)
            });
          }
        }}
      />

      <div className="grid gap-6 xl:grid-cols-2">
        <EventFeed events={dashboardQuery.data.events} />
        <SimulationRuns simulations={dashboardQuery.data.simulations} />
      </div>
    </div>
  );
}
