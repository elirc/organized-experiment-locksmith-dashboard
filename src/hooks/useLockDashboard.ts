/**
 * What this file does:
 * Encapsulates dashboard queries and mutations so UI components stay focused on display and user interaction.
 * What calls it:
 * `src/components/dashboard/DashboardShell.tsx`.
 * What it calls:
 * React Query and the browser fetch helper in `src/lib/http/client.ts`.
 * One thing a junior engineer would likely get wrong:
 * Letting every component build its own query keys, which causes inconsistent cache invalidation after mutations.
 */

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/http/client";
import { DashboardSnapshot, LockAcquireOutcome, SessionUser } from "@/types/lock";

const dashboardQueryKey = (includeHistory: boolean, limit: number) => [
  "dashboard",
  includeHistory,
  limit
] as const;

export function useSessionQuery() {
  return useQuery({
    queryKey: ["session"],
    queryFn: () => apiFetch<SessionUser>("/api/session")
  });
}

export function useDashboardQuery(includeHistory: boolean, limit: number) {
  return useQuery({
    queryKey: dashboardQueryKey(includeHistory, limit),
    queryFn: () =>
      apiFetch<DashboardSnapshot>(
        `/api/locks?includeHistory=${includeHistory ? "true" : "false"}&limit=${limit}`
      ),
    refetchInterval: 5_000
  });
}

export function useSwitchSessionMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (userId: string) =>
      apiFetch<SessionUser>("/api/session", {
        method: "POST",
        body: JSON.stringify({ userId })
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["session"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      ]);
    }
  });
}

export function useAcquireLockMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<LockAcquireOutcome>("/api/locks/acquire", {
        method: "POST",
        body: JSON.stringify(payload)
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    }
  });
}

export function useRenewLockMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ lockId, ttlSeconds }: { lockId: string; ttlSeconds: number }) =>
      apiFetch(`/api/locks/${lockId}/renew`, {
        method: "POST",
        body: JSON.stringify({ ttlSeconds })
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    }
  });
}

export function useReleaseLockMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ lockId, reason }: { lockId: string; reason?: string }) =>
      apiFetch(`/api/locks/${lockId}/release`, {
        method: "POST",
        body: JSON.stringify({ reason })
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    }
  });
}

export function useExpireStaleLocksMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () =>
      apiFetch<{ expiredCount: number; expiredLockIds: string[] }>("/api/locks/expire-stale", {
        method: "POST",
        body: JSON.stringify({})
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    }
  });
}

export function useRunSimulationMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<{
        simulationRunId: string;
        successCount: number;
        failureCount: number;
        results: Array<Record<string, unknown>>;
      }>("/api/simulations/run", {
        method: "POST",
        body: JSON.stringify(payload)
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    }
  });
}
