/**
 * What this file does:
 * Defines structured API errors so services and routes can fail with explicit HTTP intent.
 * What calls it:
 * Auth helpers, validation helpers, services, and route handlers.
 * What it calls:
 * Nothing; it is a typed error wrapper.
 * One thing a junior engineer would likely get wrong:
 * Throwing plain strings, which makes status codes and client-safe messages inconsistent.
 */

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
