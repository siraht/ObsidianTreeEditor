import { describe, expect, it } from "vitest";
import { dashboardSpecData, normalizeDashboardConfig } from "./task-dashboard-config.ts";

describe("dashboard configuration", () => {
  it("normalizes the one-line Third Space preset with safe defaults", () => {
    expect(normalizeDashboardConfig({ preset: "third-space-week" }).spec).toEqual({
      kind: "third-space-week",
      fields: ["category", "priority", "hands_on_minutes"],
      showEmpty: false,
      sortMode: "configured",
      executionStatePath: ".third-space/current-run.json",
    });
  });

  it("normalizes generic filters, groups, and sort keys", () => {
    expect(normalizeDashboardConfig({
      preset: "generic",
      source: "Projects/Tasks",
      filters: [{ field: "status", operator: "notEquals", value: "done" }],
      groupBy: "day",
      groupOrder: ["Monday", "Tuesday"],
      sort: ["priority", { field: "due", direction: "desc" }],
      fields: ["status", "priority"],
    }).spec).toMatchObject({
      kind: "generic",
      source: "Projects/Tasks",
      groupBy: "day",
      sort: [
        { field: "priority", direction: "asc" },
        { field: "due", direction: "desc" },
      ],
    });
  });

  it("rejects traversal, unknown presets, and malformed query clauses", () => {
    expect(normalizeDashboardConfig({ preset: "generic", source: "../Secrets" }).spec).toBeNull();
    expect(normalizeDashboardConfig({ preset: "mystery", source: "Tasks" }).issues).toContain(
      "Unknown dashboard preset: mystery.",
    );
    expect(normalizeDashboardConfig({
      preset: "generic",
      source: "Tasks",
      filters: [{ field: "status", operator: "maybe" }],
      sort: { field: "due", direction: "sideways" },
    }).issues).toHaveLength(2);
  });

  it("round-trips the normalized data used by immediate configuration writes", () => {
    const normalized = normalizeDashboardConfig({
      preset: "generic",
      source: "Tasks",
      groupBy: "category",
      sort: [{ field: "priority", direction: "asc" }],
      fields: ["priority"],
    });
    expect(normalized.spec).not.toBeNull();
    expect(normalizeDashboardConfig(dashboardSpecData(normalized.spec!))).toEqual(normalized);
  });
});
