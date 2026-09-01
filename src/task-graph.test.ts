import { describe, expect, it } from "vitest";
import {
  buildTaskGraph,
  hasDependencyCycle,
  occurrenceEdgeId,
  taskFromNote,
  visibleChecklistKeys,
} from "./task-graph.ts";

const task = (
  id: string,
  extra: Record<string, unknown> = {},
) => ({
  path: `Tasks/${id}.md`,
  frontmatter: {
    third_space_type: "third-space-task",
    task_id: id,
    title: id,
    assignments: {},
    occurrence_schedules: {},
    ...extra,
  },
});

const profile = {
  path: "Checklists/monday.md",
  frontmatter: {
    third_space_type: "third-space-checklist",
    profile_key: "monday_opening",
    label: "Monday Opening",
    days: [1],
  },
};

describe("task graph notes", () => {
  it("parses complete operational fields without coercing missing estimates", () => {
    expect(
      taskFromNote(
        task("task.a", {
          parent_task_id: "task.root",
          counts_toward_progress: false,
          hands_on_minutes: 3,
          elapsed_minutes: 10,
          target_ids: ["asset.a"],
          occurrence_schedules: {
            monday_opening: {
              available_local_time: "06:00",
              target_local_time: "07:00",
              dependency_occurrence_keys: ["monday_opening:task.root"],
            },
          },
        }),
      ),
    ).toMatchObject({
      id: "task.a",
      parentId: "task.root",
      countsTowardProgress: false,
      handsOnMinutes: 3,
      elapsedMinutes: 10,
      targetIds: ["asset.a"],
      occurrenceSchedules: {
        monday_opening: {
          availableLocalTime: "06:00",
          targetLocalTime: "07:00",
          dependencyOccurrenceKeys: ["monday_opening:task.root"],
        },
      },
    });
  });

  it("builds task and occurrence dependency edges", () => {
    const graph = buildTaskGraph([
      profile,
      task("task.a"),
      task("task.b", {
        dependencies: ["task.a"],
        occurrence_schedules: {
          monday_opening: {
            dependency_occurrence_keys: ["monday_opening:task.a"],
          },
        },
      }),
    ]);
    expect(graph.edges.map((edge) => edge.id)).toEqual([
      "task:task.a->task.b",
      occurrenceEdgeId("task.a", "task.b", "monday_opening"),
    ]);
    expect(graph.issues).toEqual([]);
  });

  it("rejects missing identities, parents, sources, self links, and cycles", () => {
    const graph = buildTaskGraph([
      profile,
      task("task.a", { parent_task_id: "missing", dependencies: ["task.b"] }),
      task("task.b", { dependencies: ["task.a", "missing", "task.b"] }),
    ]);
    expect(new Set(graph.issues.map((issue) => issue.code))).toEqual(
      new Set([
        "task.parent.missing",
        "dependency.source.missing",
        "dependency.self",
        "dependency.cycle",
      ]),
    );
  });

  it("tests a proposed edge without mutating graph state", () => {
    const edges = [{ source: "a", target: "b" }];
    expect(hasDependencyCycle(["a", "b"], edges, { source: "b", target: "a" })).toBe(true);
    expect(edges).toEqual([{ source: "a", target: "b" }]);
  });

  it("orders displayed checklist keys and preserves explicit exclusions", () => {
    const parsed = taskFromNote(
      task("task.a", {
        assignments: {
          later: { included: true, order: 20 },
          excluded: { included: false, order: null, excluded: true },
          first: { included: true, order: 10 },
          absent: { included: false, order: null },
        },
      }),
    );
    expect(parsed === null ? [] : visibleChecklistKeys(parsed)).toEqual([
      "first",
      "later",
      "excluded",
    ]);
  });
});
