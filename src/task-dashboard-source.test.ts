import { describe, expect, it } from "vitest";
import { replaceDashboardCodeBlock } from "./task-dashboard-source.ts";

describe("replaceDashboardCodeBlock", () => {
  it("keeps a stable start line across repeated differently-sized rewrites", () => {
    const initial = [
      "# Dashboard",
      "",
      "```tree-dashboard",
      "preset: generic",
      "source: Tasks",
      "```",
      "",
      "After",
    ].join("\n");
    const expanded = replaceDashboardCodeBlock(
      initial,
      2,
      "```tree-dashboard\npreset: generic\nsource: Tasks\nfields:\n  - category\n```",
    );
    const compact = replaceDashboardCodeBlock(
      expanded,
      2,
      "```tree-dashboard\npreset: generic\nsource: Tasks\n```",
    );
    expect(compact).toContain("\nAfter");
    expect(compact.match(/```tree-dashboard/g)).toHaveLength(1);
  });

  it("refuses to rewrite a block that moved or lost its closing fence", () => {
    expect(() => replaceDashboardCodeBlock("# moved", 0, "replacement")).toThrow(/moved/);
    expect(() => replaceDashboardCodeBlock("```tree-dashboard\npreset: generic", 0, "replacement"))
      .toThrow(/closing fence/);
  });
});
