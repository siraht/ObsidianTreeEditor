import type { Viewport } from "@xyflow/react";
import type { CanvasLayoutMode, CanvasPoint } from "./task-layout.ts";

export const TASK_CANVAS_BADGES = [
  "category",
  "priority",
  "checklists",
  "cadence",
  "hands",
  "elapsed",
  "season",
  "action",
  "targets",
  "objects",
  "tools",
  "supplies",
  "sops",
  "conditions",
  "progress",
  "notes",
  "dependencies",
] as const;

export type TaskCanvasBadge = (typeof TASK_CANVAS_BADGES)[number];

export interface TaskCanvasState {
  mode: CanvasLayoutMode;
  profileKey: string | null;
  visibleBadges: TaskCanvasBadge[];
  positions: Record<string, CanvasPoint>;
  pinnedIds: string[];
  viewport: Viewport;
  showArchived: boolean;
}

export const DEFAULT_TASK_CANVAS_STATE: TaskCanvasState = {
  mode: "dependency",
  profileKey: null,
  visibleBadges: ["category", "priority", "checklists", "cadence", "hands", "elapsed", "dependencies"],
  positions: {},
  pinnedIds: [],
  viewport: { x: 0, y: 0, zoom: 0.8 },
  showArchived: false,
};

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function normalizeTaskCanvasState(value: unknown): TaskCanvasState {
  const source = record(value);
  const mode = ["dependency", "hierarchy", "timeline", "manual"].includes(String(source.mode))
    ? (source.mode as CanvasLayoutMode)
    : DEFAULT_TASK_CANVAS_STATE.mode;
  const visibleBadges = Array.isArray(source.visibleBadges)
    ? source.visibleBadges.filter((badge): badge is TaskCanvasBadge =>
        TASK_CANVAS_BADGES.includes(badge as TaskCanvasBadge),
      )
    : [...DEFAULT_TASK_CANVAS_STATE.visibleBadges];
  const rawViewport = record(source.viewport);
  return {
    mode,
    profileKey: typeof source.profileKey === "string" && source.profileKey ? source.profileKey : null,
    visibleBadges,
    positions: Object.fromEntries(
      Object.entries(record(source.positions)).flatMap(([id, raw]) => {
        const point = record(raw);
        return typeof point.x === "number" && typeof point.y === "number"
          ? [[id, { x: point.x, y: point.y }]]
          : [];
      }),
    ),
    pinnedIds: Array.isArray(source.pinnedIds)
      ? source.pinnedIds.filter((id): id is string => typeof id === "string")
      : [],
    viewport: {
      x: typeof rawViewport.x === "number" ? rawViewport.x : 0,
      y: typeof rawViewport.y === "number" ? rawViewport.y : 0,
      zoom: typeof rawViewport.zoom === "number" ? rawViewport.zoom : 0.8,
    },
    showArchived: source.showArchived === true,
  };
}
