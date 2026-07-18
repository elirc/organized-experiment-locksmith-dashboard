/**
 * What this file does:
 * Defines the request validation boundary for lock and dashboard APIs.
 * What calls it:
 * Route handlers in `src/app/api/locks/**`.
 * What it calls:
 * Shared enums from `src/types/lock.ts`.
 * One thing a junior engineer would likely get wrong:
 * Validating only required fields and forgetting cross-field rules like optimistic mode requiring an expected version.
 */

import { z } from "zod";

import { fallbackStrategies, lockModes, scopeTypes } from "@/types/lock";

const queryBooleanSchema = z
  .enum(["true", "false"])
  .default("true")
  .transform((value) => value === "true");
// SENIOR NOTE: do not use `z.coerce.boolean()` for query strings here because `"false"` becomes truthy in JavaScript.

export const listLocksQuerySchema = z.object({
  includeHistory: queryBooleanSchema,
  limit: z.coerce.number().int().min(1).max(100).default(25)
});

export const acquireLockSchema = z
  .object({
    scopeType: z.enum(scopeTypes),
    scopeKey: z.string().trim().min(2).max(120),
    displayName: z.string().trim().min(2).max(120),
    mode: z.enum(lockModes),
    ttlSeconds: z.number().int().min(5).max(600).default(30),
    fallbackStrategy: z.enum(fallbackStrategies).default("RETURN_CONFLICT"),
    expectedVersion: z.number().int().min(0).optional(),
    metadata: z.record(z.string(), z.string()).optional()
  })
  .superRefine((value, ctx) => {
    if (value.mode === "OPTIMISTIC" && value.expectedVersion === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["expectedVersion"],
        message: "Optimistic acquisition requires an expectedVersion."
      });
    }
  });

export const renewLockSchema = z.object({
  ttlSeconds: z.number().int().min(5).max(600)
});

export const releaseLockSchema = z.object({
  reason: z.string().trim().min(3).max(200).optional()
});
