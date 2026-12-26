import { describe, expect, it } from "vitest";
import { resolveBreadcrumbSegments } from "./app-breadcrumb";

describe("resolveBreadcrumbSegments", () => {
  it("returns empty array for auth and non-app routes", () => {
    expect(resolveBreadcrumbSegments("/login")).toEqual([]);
    expect(resolveBreadcrumbSegments("/change-password")).toEqual([]);
    expect(resolveBreadcrumbSegments("/")).toEqual([]);
    expect(resolveBreadcrumbSegments("/api/health")).toEqual([]);
  });

  it("resolves /dashboard as a single current root segment", () => {
    expect(resolveBreadcrumbSegments("/dashboard")).toEqual([{ label: "Dashboard" }]);
  });

  it("resolves top-level app routes under clickable Dashboard parent", () => {
    expect(resolveBreadcrumbSegments("/sessions")).toEqual([
      { label: "Dashboard", to: "/dashboard" },
      { label: "Sessions" },
    ]);
    expect(resolveBreadcrumbSegments("/participants/")).toEqual([
      { label: "Dashboard", to: "/dashboard" },
      { label: "Participants" },
    ]);
    expect(resolveBreadcrumbSegments("/daily-report")).toEqual([
      { label: "Dashboard", to: "/dashboard" },
      { label: "Daily Report" },
    ]);
    expect(resolveBreadcrumbSegments("/recap")).toEqual([
      { label: "Dashboard", to: "/dashboard" },
      { label: "Monthly Recap" },
    ]);
    expect(resolveBreadcrumbSegments("/analytics")).toEqual([
      { label: "Dashboard", to: "/dashboard" },
      { label: "Analytics" },
    ]);
    expect(resolveBreadcrumbSegments("/history")).toEqual([
      { label: "Dashboard", to: "/dashboard" },
      { label: "Session History" },
    ]);
    expect(resolveBreadcrumbSegments("/committees")).toEqual([
      { label: "Dashboard", to: "/dashboard" },
      { label: "Committee" },
    ]);
    expect(resolveBreadcrumbSegments("/audit-logs")).toEqual([
      { label: "Dashboard", to: "/dashboard" },
      { label: "Audit Log" },
    ]);
  });

  it("resolves nested session detail route with clickable Sessions parent", () => {
    expect(resolveBreadcrumbSegments("/sessions/abc-123")).toEqual([
      { label: "Dashboard", to: "/dashboard" },
      { label: "Sessions", to: "/sessions" },
      { label: "Session Detail" },
    ]);
  });

  it("resolves nested participant profile route with dynamic full name and fallback", () => {
    expect(
      resolveBreadcrumbSegments("/participants/p-01", { participantFullName: "Ahmad Fauzan" }),
    ).toEqual([
      { label: "Dashboard", to: "/dashboard" },
      { label: "Participants", to: "/participants" },
      { label: "Ahmad Fauzan" },
    ]);

    expect(resolveBreadcrumbSegments("/participants/p-01")).toEqual([
      { label: "Dashboard", to: "/dashboard" },
      { label: "Participants", to: "/participants" },
      { label: "Participant Profile" },
    ]);

    expect(resolveBreadcrumbSegments("/participants/profile")).toEqual([
      { label: "Dashboard", to: "/dashboard" },
      { label: "Participants", to: "/participants" },
      { label: "Participant Profile" },
    ]);
  });
});
