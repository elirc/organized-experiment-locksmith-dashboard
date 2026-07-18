/**
 * What this file does:
 * Provides a small browser-side fetch helper with consistent request and error handling.
 * What calls it:
 * React hooks in `src/hooks/useLockDashboard.ts`.
 * What it calls:
 * Browser `fetch`.
 * One thing a junior engineer would likely get wrong:
 * Forgetting to normalize error responses, which makes every component handle failures differently.
 */

export async function apiFetch<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {})
    }
  });

  const body = (await response.json()) as
    | { data: T }
    | { error: { message: string; code: string } };

  if (!response.ok || "error" in body) {
    throw new Error("error" in body ? body.error.message : "Request failed.");
  }

  return body.data;
}
