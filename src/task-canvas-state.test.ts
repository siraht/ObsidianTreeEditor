import { describe, expect, it } from "vitest";
import { DEFAULT_TASK_CANVAS_STATE, normalizeTaskCanvasState } from "./task-canvas-state.ts";

describe("task canvas state", () => {
  it("uses safe defaults for invalid persisted data", () => {
    expect(normalizeTaskCanvasState({ mode: "oops", viewport: { zoom: "wide" } })).toEqual(
      DEFAULT_TASK_CANVAS_STATE,
    );
  });

  it("retains valid display, position, and viewport choices", () => {
    expect(normalizeTaskCanvasState({
      mode: "timeline",
      profileKey: "m_closing",
      visibleBadges: ["hands", "objects", "unknown"],
      positions: { task: { x: 12, y: 24 }, bad: { x: "12", y: 24 } },
      pinnedIds: ["task", 42],
      viewport: { x: -10, y: 8, zoom: 1.2 },
      showArchived: true,
    })).toEqual({
      mode: "timeline",
      profileKey: "m_closing",
      visibleBadges: ["hands", "objects"],
      positions: { task: { x: 12, y: 24 } },
      pinnedIds: ["task"],
      viewport: { x: -10, y: 8, zoom: 1.2 },
      showArchived: true,
    });
  });
});
