import { describe, expect, it } from "vitest";
import { layoutTaskNodes, timelinePositions, timelineTicks } from "./task-layout.ts";
import type { TaskGraphNode } from "./task-graph.ts";

function node(id: string, parentId: string | null = null, time: string | null = null): TaskGraphNode {
  return {
    id,
    path: `Tasks/${id}.md`,
    title: id,
    parentId,
    nodeKind: "task",
    category: id === "c" ? "Saunas" : "Cold Plunges",
    priority: "P3",
    countsTowardProgress: true,
    handsOnMinutes: 3,
    elapsedMinutes: 10,
    seasonStart: null,
    seasonEnd: null,
    managerNotes: "",
    assignments: {},
    occurrenceSchedules: time === null ? {} : {
      monday_opening: {
        availableLocalTime: time,
        targetLocalTime: null,
        hardDeadlineLocalTime: null,
        handsOnMinutes: 3,
        elapsedMinutes: 10,
        dependencyOccurrenceKeys: [],
      },
    },
    dependencies: [],
    taskId: id,
    subtaskPath: "",
    actionKind: "action.test",
    targetIds: [],
    objectIds: [],
    toolIds: [],
    supplyIds: [],
    sopIds: [],
    conditionIds: [],
    archived: false,
    orderKey: id,
    version: 1,
    identityStatus: "resolved",
    protectedSource: {},
  };
}

function assignedNode(id: string, order: number): TaskGraphNode {
  const value = node(id);
  value.assignments.monday_closing = { included: true, order };
  value.occurrenceSchedules.monday_closing = {
    availableLocalTime: null,
    targetLocalTime: null,
    hardDeadlineLocalTime: null,
    handsOnMinutes: value.handsOnMinutes,
    elapsedMinutes: value.elapsedMinutes,
    dependencyOccurrenceKeys: [],
  };
  return value;
}

describe("task canvas layouts", () => {
  it("places timeline tasks by local time and separates collisions", () => {
    const positions = timelinePositions([node("a", null, "06:00"), node("b", null, "06:00"), node("c", null, "08:00")], "monday_opening");
    expect(positions.a?.x).toBe(335);
    expect(positions.b?.x).toBe(335);
    expect(positions.b!.y).toBeGreaterThan(positions.a!.y);
    expect(positions.c!.x).toBeGreaterThan(positions.a!.x);
    expect(positions.c!.y).toBeGreaterThan(positions.a!.y);
  });

  it("sequences untimed checklist tasks from the operational phase start", () => {
    const positions = timelinePositions([assignedNode("later", 2), assignedNode("first", 1)], "monday_closing");
    expect(positions.first?.x).toBe((20 * 60 - 300) * 3.25 + 140);
    expect(positions.later!.x).toBeGreaterThan(positions.first!.x);
  });

  it("uses saved positions in manual mode", async () => {
    const positions = await layoutTaskNodes([node("a"), node("b")], [], {
      mode: "manual",
      profileKey: null,
      savedPositions: { a: { x: 99, y: 101 } },
      pinnedIds: new Set(),
    });
    expect(positions.a).toEqual({ x: 99, y: 101 });
    expect(positions.b).toBeDefined();
  });

  it("lays out hierarchy left to right and respects pinned nodes", async () => {
    const positions = await layoutTaskNodes([node("a"), node("b", "a")], [], {
      mode: "hierarchy",
      profileKey: null,
      savedPositions: { b: { x: 900, y: 700 } },
      pinnedIds: new Set(["b"]),
    });
    expect(positions.b).toEqual({ x: 900, y: 700 });
    expect(positions.a).toBeDefined();
  });

  it("builds a readable time ruler", () => {
    expect(timelineTicks(5, 7).map((tick) => tick.label)).toEqual(["5a", "6a", "7a"]);
  });
});
