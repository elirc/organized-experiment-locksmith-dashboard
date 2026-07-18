import { describe, expect, it } from "vitest";

import { acquireLockSchema } from "@/lib/validation/lockSchemas";

describe("acquireLockSchema", () => {
  it("rejects optimistic lock requests without an expected version", () => {
    // This test matters because optimistic concurrency looks harmless until a missing version
    // check allows two writers to both believe they own the same update.
    const result = acquireLockSchema.safeParse({
      scopeType: "RESOURCE",
      scopeKey: "invoice:123",
      displayName: "Invoice 123",
      mode: "OPTIMISTIC",
      ttlSeconds: 30,
      fallbackStrategy: "RETURN_CONFLICT"
    });

    expect(result.success).toBe(false);
  });
});
