/**
 * What this file does:
 * Creates a singleton Prisma client for repositories and services.
 * What calls it:
 * Repository files in `src/repositories/**`.
 * What it calls:
 * `PrismaClient` from `@prisma/client`.
 * One thing a junior engineer would likely get wrong:
 * Instantiating a new database client per request and causing connection churn in development.
 */

import { PrismaClient } from "@prisma/client";

declare global {
  var __prisma: PrismaClient | undefined;
}

export const prisma =
  global.__prisma ??
  new PrismaClient({
    log: ["warn", "error"]
  });

if (process.env.NODE_ENV !== "production") {
  global.__prisma = prisma;
}
