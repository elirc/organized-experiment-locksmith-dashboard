/**
 * What this file does:
 * Centralizes JSON success and error responses for API handlers.
 * What calls it:
 * Route handlers in `src/app/api/**`.
 * What it calls:
 * `ApiError` and `zod` error formatting.
 * One thing a junior engineer would likely get wrong:
 * Returning different error shapes from each route, which makes the frontend handle every endpoint differently.
 */

import { ZodError } from "zod";

import { ApiError } from "@/lib/http/apiError";

export function jsonOk<T>(data: T, init?: ResponseInit) {
  return Response.json({ data }, init);
}

export function toErrorResponse(error: unknown) {
  if (error instanceof ApiError) {
    return Response.json(
      {
        error: {
          code: error.code,
          message: error.message,
          details: error.details ?? null
        }
      },
      { status: error.status }
    );
  }

  if (error instanceof ZodError) {
    return Response.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed.",
          details: error.flatten()
        }
      },
      { status: 400 }
    );
  }

  return Response.json(
    {
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred."
      }
    },
    { status: 500 }
  );
}
