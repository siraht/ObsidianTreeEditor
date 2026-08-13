import ELK from "elkjs/lib/elk.bundled.js";
import type { TaskGraphEdge, TaskGraphNode } from "./task-graph.ts";

export type CanvasLayoutMode = "dependency" | "hierarchy" | "timeline" | "manual";

export interface CanvasPoint {
  x: number;
  y: number;
}

export interface TaskLayoutOptions {
  mode: CanvasLayoutMode;
  profileKey: string | null;
  savedPositions: Readonly<Record<string, CanvasPoint>>;
  pinnedIds: ReadonlySet<string>;
}

const NODE_WIDTH = 286;
const NODE_HEIGHT = 178;

function localMinutes(value: string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const match = /^(\d{2}):(\d{2})$/u.exec(value);
  if (match === null) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function timelineMinute(node: TaskGraphNode, profileKey: string | null): number | null {
  const schedules = profileKey === null
    ? Object.values(node.occurrenceSchedules)
    : [node.occurrenceSchedules[profileKey]].filter((value) => value !== undefined);
  const candidates = schedules.flatMap((schedule) => {
    const target = localMinutes(schedule.targetLocalTime);
    const available = localMinutes(schedule.availableLocalTime);
    return target ?? available ?? [];
  });
  return candidates.length ? Math.min(...candidates) : null;
}

export function timelinePositions(
  nodes: readonly TaskGraphNode[],
  profileKey: string | null,
): Record<string, CanvasPoint> {
  const categoryOrder = [...new Set(nodes.map((node) => node.category))].sort();
  const categoryIndex = new Map(categoryOrder.map((category, index) => [category, index]));
  const rows = new Map<string, number>();
  return Object.fromEntries(
    [...nodes]
      .sort(
        (left, right) =>
          (timelineMinute(left, profileKey) ?? Number.MAX_SAFE_INTEGER) -
            (timelineMinute(right, profileKey) ?? Number.MAX_SAFE_INTEGER) ||
          left.title.localeCompare(right.title),
      )
      .map((node) => {
        const minute = timelineMinute(node, profileKey);
        const bucket = `${node.category}:${minute ?? "unscheduled"}`;
        const row = rows.get(bucket) ?? 0;
        rows.set(bucket, row + 1);
        const category = categoryIndex.get(node.category) ?? 0;
        return [
          node.id,
          {
            x: minute === null ? 3100 : Math.max(0, minute - 300) * 3.25 + 140,
            y: category * 210 + row * (NODE_HEIGHT + 18) + 90,
          },
        ];
      }),
  );
}

function manualPositions(
  nodes: readonly TaskGraphNode[],
  saved: Readonly<Record<string, CanvasPoint>>,
): Record<string, CanvasPoint> {
  return Object.fromEntries(
    nodes.map((node, index) => [
      node.id,
      saved[node.id] ?? {
        x: (index % 6) * (NODE_WIDTH + 44),
        y: Math.floor(index / 6) * (NODE_HEIGHT + 44),
      },
    ]),
  );
}

export async function layoutTaskNodes(
  nodes: readonly TaskGraphNode[],
  edges: readonly TaskGraphEdge[],
  options: TaskLayoutOptions,
): Promise<Record<string, CanvasPoint>> {
  if (options.mode === "manual") return manualPositions(nodes, options.savedPositions);
  if (options.mode === "timeline") {
    const positions = timelinePositions(nodes, options.profileKey);
    for (const id of options.pinnedIds) {
      if (options.savedPositions[id] !== undefined) positions[id] = options.savedPositions[id];
    }
    return positions;
  }
  const visible = new Set(nodes.map((node) => node.id));
  const layoutEdges = options.mode === "hierarchy"
    ? nodes.flatMap((node) =>
        node.parentId !== null && visible.has(node.parentId)
          ? [{ id: `parent:${node.parentId}->${node.id}`, source: node.parentId, target: node.id }]
          : [],
      )
    : edges.filter((edge) => visible.has(edge.source) && visible.has(edge.target));
  const elk = new ELK();
  const graph = await elk.layout({
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.spacing.nodeNode": "46",
      "elk.layered.spacing.nodeNodeBetweenLayers": "110",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
    },
    children: nodes.map((node) => ({ id: node.id, width: NODE_WIDTH, height: NODE_HEIGHT })),
    edges: layoutEdges.map((edge) => ({ id: edge.id, sources: [edge.source], targets: [edge.target] })),
  });
  const positions = Object.fromEntries(
    (graph.children ?? []).map((node) => [node.id, { x: node.x ?? 0, y: node.y ?? 0 }]),
  );
  for (const id of options.pinnedIds) {
    if (options.savedPositions[id] !== undefined) positions[id] = options.savedPositions[id];
  }
  return positions;
}

export function timelineTicks(startHour = 5, endHour = 24): { label: string; x: number }[] {
  return Array.from({ length: endHour - startHour + 1 }, (_, index) => {
    const hour = startHour + index;
    const display = hour === 24 ? "12a" : hour === 12 ? "12p" : hour > 12 ? `${hour - 12}p` : `${hour}a`;
    return { label: display, x: (hour * 60 - 300) * 3.25 + 140 };
  });
}
