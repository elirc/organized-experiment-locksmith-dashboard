"use client";

/**
 * What this file does:
 * Wraps the React tree with React Query so dashboard widgets can share cached server state.
 * What calls it:
 * `src/app/layout.tsx` renders this provider around every page.
 * What it calls:
 * React Query's `QueryClientProvider` and `ReactQueryDevtools`.
 * One thing a junior engineer would likely get wrong:
 * Recreating the query client on every render, which silently breaks caching and mutation invalidation.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { useState } from "react";

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 5_000,
            refetchOnWindowFocus: false
          }
        }
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  );
}
