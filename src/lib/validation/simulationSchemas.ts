/**
 * What this file does:
 * Defines the request validation boundary for contention simulations.
 * What calls it:
 * `src/app/api/simulations/run/route.ts`.
 * What it calls:
 * Shared enums from `src/types/lock.ts`.
 * One thing a junior engineer would likely get wrong:
 * Accepting unbounded actor counts and jitter values, which can turn a demo endpoint into a denial-of-service vector.
 */

import { z } from "zod";

import { fallbackStrategies, lockModes, scopeTypes } from "@/types/lock";

export const runSimulationSchema = z
  .object({
    scopeType: z.enum(scopeTypes),
    scopeKey: z.string().trim().min(2).max(120),
    displayName: z.string().trim().min(2).max(120),
    mode: z.enum(lockModes),
    actorCount: z.number().int().min(2).max(12),
    ttlSeconds: z.number().int().min(5).max(120).default(20),
    jitterMs: z.number().int().min(0).max(3_000).default(250),
    holdMs: z.number().int().min(10).max(5_000).default(200),
    fallbackStrategy: z.enum(fallbackStrategies).default("QUEUE_RETRY"),
    expectedVersion: z.number().int().min(0).optional()
  })
  .superRefine((value, ctx) => {
    // SENIOR NOTE: unbounded actor counts turn a teaching endpoint into an accidental load test against your own app.
    if (value.mode === "OPTIMISTIC" && value.expectedVersion === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["expectedVersion"],
        message: "Optimistic simulation requires an expectedVersion seed."
      });
    }
  });
