import { describe, expect, it } from "vitest";
import {
  normalizeExecutionStateSnapshot,
  projectThirdSpaceWeek,
  queryGenericDashboard,
  type DashboardNote,
  type ExecutionState,
  type GenericDashboardSpec,
  type ThirdSpaceDashboardSpec,
} from "./task-dashboard-engine.ts";
import type { TaskGraph, TaskGraphNode } from "./task-graph.ts";

const generic: GenericDashboardSpec = {
  kind: "generic",
  source: "Tasks",
  filters: [],
  groupBy: "day",
  groupOrder: ["Monday", "Tuesday"],
  multiValueGroups: false,
  sort: [
    { field: "priority", direction: "asc" },
    { field: "estimate", direction: "desc" },
  ],
  fields: ["priority"],
};

describe("generic dashboard projection", () => {
  it("filters, groups in explicit order, and sorts with stable missing values", () => {
    const notes: DashboardNote[] = [
      note("Tasks/c.md", { day: "Tuesday", priority: "P1", estimate: 5 }),
      note("Tasks/b.md", { day: "Monday", priority: "P2", estimate: 10 }),
      note("Tasks/a.md", { day: "Monday", priority: "P2", estimate: 20 }),
      note("Tasks/d.md", { priority: "P0" }),
    ];
    const groups = queryGenericDashboard(notes, generic);
    expect(groups.map((group) => group.key)).toEqual(["Monday", "Tuesday", "(Missing)"]);
    expect(groups[0]?.rows.map((row) => row.path)).toEqual(["Tasks/a.md", "Tasks/b.md"]);
  });

  it("supports declarative filters and multi-valued groups without duplicate rows", () => {
    const notes = [
      note("Tasks/a.md", { status: "ready", teams: ["Front", "Closing", "Front"] }),
      note("Tasks/b.md", { status: "done", teams: ["Closing"] }),
    ];
    const groups = queryGenericDashboard(notes, {
      ...generic,
      filters: [{ field: "status", operator: "notEquals", value: "done" }],
      groupBy: "teams",
      groupOrder: [],
      multiValueGroups: true,
      sort: [],
    });
    expect(groups.map((group) => [group.key, group.rows.length])).toEqual([
      ["Closing", 1],
      ["Front", 1],
    ]);
  });
});

describe("Third Space weekly projection", () => {
  const spec: ThirdSpaceDashboardSpec = {
    kind: "third-space-week",
    fields: ["priority"],
    showEmpty: false,
    sortMode: "configured",
    executionStatePath: ".third-space/current-run.json",
  };

  it("resolves inherited membership, explicit excludes, day order, hierarchy, and configured order", () => {
    const parent = task("parent", null, "a1", {
      weekday_opening: { included: true, order: 20 },
    });
    const first = task("first", null, "a0", {
      monday_opening: { included: true, order: 10 },
    });
    const child = task("child", "parent", "a2", {
      weekday_opening: { included: true, order: 21 },
    });
    const excluded = task("excluded", null, "a3", {
      weekday_opening: { included: true, order: 5 },
      monday_opening: { included: false, order: null, excluded: true },
    });
    const week = projectThirdSpaceWeek(graph([parent, first, child, excluded]), spec);
    expect(week.map((day) => day.label)).toEqual([
      "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
    ]);
    const monday = week[0]?.phases[0];
    expect(monday?.label).toBe("Customer-Ready Opening");
    expect(monday?.rows.map((row) => row.task.id)).toEqual(["first", "parent", "child"]);
    expect(monday?.rows.map((row) => row.depth)).toEqual([0, 0, 1]);
    expect(monday?.rows[1]?.inherited).toBe(true);
  });

  it("matches employee timeline urgency bands inside each phase", () => {
    const tasks = [
      task("configured", null, "a1", { monday_opening: { included: true, order: 10 } }, "P1"),
      task("missed", null, "a2", { monday_opening: { included: true, order: 20 } }, "P4"),
      task("soon", null, "a3", { monday_opening: { included: true, order: 30 } }, "P3"),
      task("overdue", null, "a4", { monday_opening: { included: true, order: 40 } }, "P3"),
      task("hard", null, "a5", { monday_opening: { included: true, order: 50 } }, "P3"),
      task("blocked", null, "a6", { monday_opening: { included: true, order: 1 } }, "P1"),
      task("done", null, "a7", { monday_opening: { included: true, order: 1 } }, "P1"),
    ];
    const states = new Map<string, ExecutionState>([
      ["monday_opening:configured", { actionable: true, cadence: { score: 0 } }],
      ["monday_opening:missed", { actionable: true, cadence: { score: 24 } }],
      ["monday_opening:soon", { attentionSoon: true }],
      ["monday_opening:overdue", { attentionOverdue: true }],
      ["monday_opening:hard", { hardOverdue: true }],
      ["monday_opening:blocked", { dependencyBlocked: true }],
      ["monday_opening:done", { done: true }],
    ]);
    const week = projectThirdSpaceWeek(graph(tasks), { ...spec, sortMode: "timeline" }, states);
    expect(week[0]?.phases[0]?.rows.map((row) => row.task.id)).toEqual([
      "hard", "overdue", "soon", "configured", "missed", "blocked", "done",
    ]);
  });
});

describe("execution state snapshot", () => {
  it("accepts the versioned local format and rejects malformed snapshots", () => {
    const valid = normalizeExecutionStateSnapshot({
      version: 1,
      generatedAt: "2026-09-01T00:00:00Z",
      states: { "monday_opening:task": { done: true, cadence: { score: 4 } } },
    });
    expect(valid?.states.get("monday_opening:task")).toEqual({ done: true, cadence: { score: 4 } });
    expect(normalizeExecutionStateSnapshot({ version: 2, states: {} })).toBeNull();
    expect(normalizeExecutionStateSnapshot({ version: 1, generatedAt: "x", states: { task: [] } })).toBeNull();
  });
});

function note(path: string, values: Record<string, unknown>): DashboardNote {
  return { path, title: path, values };
}

function graph(nodes: TaskGraphNode[]): TaskGraph {
  return { nodes, profiles: [], edges: [], issues: [] };
}

function task(
  id: string,
  parentId: string | null,
  orderKey: string,
  assignments: TaskGraphNode["assignments"],
  priority = "P3",
): TaskGraphNode {
  return {
    id,
    path: `Tasks/${id}.md`,
    title: id,
    parentId,
    nodeKind: "task",
    category: "Test",
    priority,
    countsTowardProgress: true,
    handsOnMinutes: null,
    elapsedMinutes: null,
    seasonStart: null,
    seasonEnd: null,
    managerNotes: "",
    assignments,
    occurrenceSchedules: {},
    dependencies: [],
    taskId: id,
    subtaskPath: "",
    actionKind: "",
    targetIds: [],
    objectIds: [],
    toolIds: [],
    supplyIds: [],
    sopIds: [],
    conditionIds: [],
    archived: false,
    orderKey,
    version: 1,
    identityStatus: "resolved",
    protectedSource: {},
  };
}
