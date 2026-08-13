import ELK from "elkjs/lib/elk.bundled.js";
import type { TaskGraphEdge, TaskGraphNode } from "./task-graph.ts";
import { resolveAssignment } from "./third-space-profiles.ts";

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

function phaseStartMinute(profileKey: string): number {
  const key = profileKey.toLocaleLowerCase();
  if (key.includes("6_7") || key.includes("6-7")) return 6 * 60;
  if (key.includes("7_9") || key.includes("7-9")) return 7 * 60;
  if (key.includes("opening")) return 8 * 60;
  if (key.includes("cleaning")) return 10 * 60;
  if (key.includes("reopen")) return 11 * 60;
  if (key.includes("midday")) return 12 * 60;
  if (key.includes("closing")) return 20 * 60;
  return 5 * 60;
}

function fallbackTimelineMinutes(
  nodes: readonly TaskGraphNode[],
  profileKey: string | null,
): Map<string, number> {
  if (profileKey === null) {
    return new Map(nodes.map((node) => {
      const candidates = Object.keys(node.occurrenceSchedules).map(phaseStartMinute);
      const order = Object.values(node.assignments)
        .filter((assignment) => assignment.included && assignment.order !== null)
        .map((assignment) => assignment.order as number);
      return [node.id, (candidates.length ? Math.min(...candidates) : 5 * 60) + (order.length ? Math.min(...order) * 2 : 0)];
    }));
  }
  let cursor = phaseStartMinute(profileKey);
  const fallback = new Map<string, number>();
  const ordered = [...nodes].sort((left, right) => {
    const leftOrder = resolveAssignment(left.assignments, profileKey).order ?? Number.MAX_SAFE_INTEGER;
    const rightOrder = resolveAssignment(right.assignments, profileKey).order ?? Number.MAX_SAFE_INTEGER;
    return leftOrder - rightOrder || left.title.localeCompare(right.title);
  });
  for (const node of ordered) {
    if (!resolveAssignment(node.assignments, profileKey).included) continue;
    fallback.set(node.id, cursor);
    cursor += Math.max(3, node.handsOnMinutes ?? 3);
  }
  return fallback;
}

export function timelinePositions(
  nodes: readonly TaskGraphNode[],
  profileKey: string | null,
): Record<string, CanvasPoint> {
  const categoryOrder = [...new Set(nodes.map((node) => node.category))].sort();
  const fallback = fallbackTimelineMinutes(nodes, profileKey);
  const minuteFor = (node: TaskGraphNode): number | null => timelineMinute(node, profileKey) ?? fallback.get(node.id) ?? null;
  const positions: Record<string, CanvasPoint> = {};
  let categoryTop = 90;
  for (const category of categoryOrder) {
    const laneEnds: number[] = [];
    const categoryNodes = nodes
      .filter((node) => node.category === category)
      .sort(
        (left, right) =>
          (minuteFor(left) ?? Number.MAX_SAFE_INTEGER) -
            (minuteFor(right) ?? Number.MAX_SAFE_INTEGER) ||
          left.title.localeCompare(right.title),
      );
    for (const node of categoryNodes) {
      const minute = minuteFor(node);
      const x = minute === null ? 3100 : Math.max(0, minute - 300) * 3.25 + 140;
      let lane = laneEnds.findIndex((end) => end + 18 <= x);
      if (lane < 0) lane = laneEnds.length;
      laneEnds[lane] = x + NODE_WIDTH;
      positions[node.id] = { x, y: categoryTop + lane * (NODE_HEIGHT + 18) };
    }
    categoryTop += Math.max(1, laneEnds.length) * (NODE_HEIGHT + 18) + 54;
  }
  return positions;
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
