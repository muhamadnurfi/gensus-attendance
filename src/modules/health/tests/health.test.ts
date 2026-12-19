import { describe, expect, it } from "vitest";
import { assertNotProduction } from "@/lib/env";
import { evaluateSystemHealth } from "../index";

describe("health module", () => {
  it("reports ok when database is connected", () => {
    const fixedNow = new Date("2026-12-19T12:00:00.000Z");
    const result = evaluateSystemHealth({
      appEnv: "development",
      database: { status: "connected", source: "hyperdrive" },
      now: fixedNow,
    });

    expect(result).toEqual({
      app: "gensus-attendance",
      status: "ok",
      env: "development",
      database: { status: "connected", source: "hyperdrive" },
      timestamp: "2026-12-19T12:00:00.000Z",
    });
  });

  it("reports ok when database is not yet configured in local Stage 1 setup", () => {
    const result = evaluateSystemHealth({
      appEnv: "development",
      database: { status: "unconfigured" },
      now: new Date("2026-12-19T12:00:00.000Z"),
    });

    expect(result.status).toBe("ok");
    expect(result.database.status).toBe("unconfigured");
  });

  it("reports degraded when database check returns an error", () => {
    const result = evaluateSystemHealth({
      appEnv: "production",
      database: { status: "error", source: "hyperdrive" },
      now: new Date("2026-12-19T12:00:00.000Z"),
    });

    expect(result.status).toBe("degraded");
  });
});

describe("environment safety guard", () => {
  it("blocks development operations when APP_ENV is production", () => {
    expect(() =>
      assertNotProduction({
        appEnv: "production",
        databaseUrl: "postgresql://user:pass@localhost:5432/gensus_dev",
      }),
    ).toThrow(/production/i);
  });

  it("blocks development operations when database URL targets gensus-prod", () => {
    expect(() =>
      assertNotProduction({
        appEnv: "development",
        databaseUrl: "postgresql://user:pass@ep-123.neon.tech/gensus-prod",
      }),
    ).toThrow(/production/i);
  });

  it("allows development operations against development database", () => {
    expect(() =>
      assertNotProduction({
        appEnv: "development",
        databaseUrl: "postgresql://user:pass@ep-123.neon.tech/gensus_dev",
      }),
    ).not.toThrow();
  });
});
