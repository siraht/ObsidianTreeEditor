import type { TaskGraph, TaskGraphNode } from "./task-graph.ts";
import { resolveAssignment } from "./third-space-profiles.ts";

export type SortDirection = "asc" | "desc";

export interface DashboardNote {
  path: string;
  title: string;
  values: Readonly<Record<string, unknown>>;
}

export interface DashboardFilter {
  field: string;
  operator: "equals" | "notEquals" | "contains" | "exists";
  value?: unknown;
}

export interface DashboardSort {
  field: string;
  direction: SortDirection;
}

export interface GenericDashboardSpec {
  kind: "generic";
  source: string;
  filters: DashboardFilter[];
  groupBy: string | null;
  groupOrder: string[];
  multiValueGroups: boolean;
  sort: DashboardSort[];
  fields: string[];
}

export interface GenericDashboardGroup {
  key: string;
  label: string;
  rows: DashboardNote[];
}

export type EmployeeSortMode = "configured" | "timeline" | "impact";

export interface ExecutionState {
  actionable?: boolean;
  done?: boolean;
  unavailable?: boolean;
  dependencyBlocked?: boolean;
  hardOverdue?: boolean;
  attentionOverdue?: boolean;
  targetOverdue?: boolean;
  attentionSoon?: boolean;
  cadence?: { score?: number };
}

export interface ExecutionStateSnapshot {
  version: 1;
  generatedAt: string;
  states: Map<string, ExecutionState>;
}

export interface ThirdSpaceDashboardSpec {
  kind: "third-space-week";
  fields: string[];
  showEmpty: boolean;
  sortMode: EmployeeSortMode;
  executionStatePath: string;
}

export interface ThirdSpaceDashboardRow {
  occurrenceKey: string;
  profileKey: string;
  task: TaskGraphNode;
  configuredOrder: number | null;
  inherited: boolean;
  depth: number;
}

export interface ThirdSpaceDashboardPhase {
  profileKey: string;
  label: string;
  rows: ThirdSpaceDashboardRow[];
}

export interface ThirdSpaceDashboardDay {
  key: string;
  label: string;
  phases: ThirdSpaceDashboardPhase[];
}

const MISSING_GROUP = "(Missing)";

const WEEK: readonly {
  key: string;
  label: string;
  profiles: readonly { key: string; label: string }[];
}[] = [
  weekday("monday", "Monday"),
  weekday("tuesday", "Tuesday"),
  weekday("wednesday", "Wednesday"),
  weekday("thursday", "Thursday"),
  weekday("friday", "Friday"),
  weekend("saturday", "Saturday"),
  weekend("sunday", "Sunday"),
];

function weekday(key: string, label: string) {
  return {
    key,
    label,
    profiles: [
      { key: `${key}_opening`, label: "Customer-Ready Opening" },
      { key: `${key}_7_9`, label: "7–9am" },
      { key: `${key}_cleaning`, label: "Cleaning" },
      { key: `${key}_reopen`, label: "Ready to Reopen" },
      { key: `${key}_midday`, label: "Midday" },
      { key: `${key}_closing`, label: "Closing" },
    ],
  } as const;
}

function weekend(key: string, label: string) {
  return {
    key,
    label,
    profiles: [
      { key: `${key}_opening`, label: "Full Opening" },
      { key: `${key}_midday`, label: "Midday" },
      { key: `${key}_closing`, label: "Closing" },
    ],
  } as const;
}

export function queryGenericDashboard(
  notes: readonly DashboardNote[],
  spec: GenericDashboardSpec,
): GenericDashboardGroup[] {
  const filtered = notes.filter((note) =>
    spec.filters.every((filter) => matchesFilter(note.values, filter)),
  );
  const groups = new Map<string, DashboardNote[]>();
  for (const note of filtered) {
    for (const key of groupKeys(note, spec)) {
      const rows = groups.get(key) ?? [];
      if (!rows.some((row) => row.path === note.path)) rows.push(note);
      groups.set(key, rows);
    }
  }
  if (spec.groupBy === null && !groups.has("")) groups.set("", []);
  const explicitOrder = new Map(spec.groupOrder.map((key, index) => [key, index]));
  return [...groups.entries()]
    .map(([key, rows]) => ({
      key,
      label: key === "" ? "Tasks" : key,
      rows: [...rows].sort((left, right) => compareNotes(left, right, spec.sort)),
    }))
    .sort(
      (left, right) =>
        (explicitOrder.get(left.key) ?? Number.MAX_SAFE_INTEGER) -
          (explicitOrder.get(right.key) ?? Number.MAX_SAFE_INTEGER) ||
        left.key.localeCompare(right.key, undefined, { numeric: true, sensitivity: "base" }),
    );
}

function matchesFilter(
  values: Readonly<Record<string, unknown>>,
  filter: DashboardFilter,
): boolean {
  const actual = values[filter.field];
  switch (filter.operator) {
    case "exists":
      return filter.value === false ? isMissing(actual) : !isMissing(actual);
    case "equals":
      return equalValue(actual, filter.value);
    case "notEquals":
      return !equalValue(actual, filter.value);
    case "contains":
      return Array.isArray(actual)
        ? actual.some((entry) => equalValue(entry, filter.value))
        : typeof actual === "string" && typeof filter.value === "string"
          ? actual.toLocaleLowerCase().includes(filter.value.toLocaleLowerCase())
          : false;
  }
}

function equalValue(left: unknown, right: unknown): boolean {
  if (typeof left === "string" && typeof right === "string") {
    return left.toLocaleLowerCase() === right.toLocaleLowerCase();
  }
  return Object.is(left, right);
}

function groupKeys(note: DashboardNote, spec: GenericDashboardSpec): string[] {
  if (spec.groupBy === null) return [""];
  const value = note.values[spec.groupBy];
  if (spec.multiValueGroups && Array.isArray(value)) {
    const keys = value.map(groupLabel).filter((key) => key !== MISSING_GROUP);
    return keys.length === 0 ? [MISSING_GROUP] : [...new Set(keys)];
  }
  return [groupLabel(value)];
}

function groupLabel(value: unknown): string {
  if (isMissing(value)) return MISSING_GROUP;
  if (Array.isArray(value)) return value.map(groupLabel).join(", ");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string" || typeof value === "number") return String(value);
  return JSON.stringify(value);
}

function isMissing(value: unknown): boolean {
  return value === undefined || value === null || value === "";
}

function compareNotes(
  left: DashboardNote,
  right: DashboardNote,
  sorts: readonly DashboardSort[],
): number {
  for (const sort of sorts) {
    const compared = compareValue(left.values[sort.field], right.values[sort.field]);
    if (compared !== 0) return sort.direction === "desc" ? -compared : compared;
  }
  return left.path.localeCompare(right.path, undefined, { numeric: true, sensitivity: "base" });
}

function compareValue(left: unknown, right: unknown): number {
  if (isMissing(left)) return isMissing(right) ? 0 : 1;
  if (isMissing(right)) return -1;
  if (typeof left === "number" && typeof right === "number") return left - right;
  if (typeof left === "boolean" && typeof right === "boolean") return Number(left) - Number(right);
  return groupLabel(left).localeCompare(groupLabel(right), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

export function projectThirdSpaceWeek(
  graph: TaskGraph,
  spec: ThirdSpaceDashboardSpec,
  executionStates: ReadonlyMap<string, ExecutionState> = new Map(),
): ThirdSpaceDashboardDay[] {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  return WEEK.map((day) => ({
    key: day.key,
    label: day.label,
    phases: day.profiles
      .map((profile) => {
        const rows = graph.nodes
          .filter((task) => !task.archived)
          .flatMap((task): ThirdSpaceDashboardRow[] => {
            const assignment = resolveAssignment(task.assignments, profile.key);
            return assignment.included
              ? [
                  {
                    occurrenceKey: `${profile.key}:${task.id}`,
                    profileKey: profile.key,
                    task,
                    configuredOrder: assignment.order,
                    inherited: assignment.inherited === true,
                    depth: includedDepth(task, byId, profile.key),
                  },
                ]
              : [];
          });
        rows.sort((left, right) =>
          compareThirdSpaceRows(left, right, spec.sortMode, executionStates),
        );
        return { profileKey: profile.key, label: profile.label, rows };
      })
      .filter((phase) => spec.showEmpty || phase.rows.length > 0),
  }));
}

function includedDepth(
  task: TaskGraphNode,
  byId: ReadonlyMap<string, TaskGraphNode>,
  profileKey: string,
): number {
  let depth = 0;
  let parentId = task.parentId;
  const visited = new Set([task.id]);
  while (parentId !== null && !visited.has(parentId)) {
    visited.add(parentId);
    const parent = byId.get(parentId);
    if (parent === undefined || !resolveAssignment(parent.assignments, profileKey).included) break;
    depth += 1;
    parentId = parent.parentId;
  }
  return depth;
}

function compareThirdSpaceRows(
  left: ThirdSpaceDashboardRow,
  right: ThirdSpaceDashboardRow,
  mode: EmployeeSortMode,
  states: ReadonlyMap<string, ExecutionState>,
): number {
  if (mode === "timeline") {
    const leftState = states.get(left.occurrenceKey) ?? {};
    const rightState = states.get(right.occurrenceKey) ?? {};
    const result =
      timelineBand(leftState) - timelineBand(rightState) ||
      Number(Boolean(rightState.hardOverdue)) - Number(Boolean(leftState.hardOverdue)) ||
      configuredOrder(left) - configuredOrder(right) ||
      cadenceScore(rightState) - cadenceScore(leftState) ||
      priorityRank(left.task.priority) - priorityRank(right.task.priority);
    if (result !== 0) return result;
  } else if (mode === "impact") {
    const leftState = states.get(left.occurrenceKey) ?? {};
    const rightState = states.get(right.occurrenceKey) ?? {};
    const result =
      priorityRank(left.task.priority) - priorityRank(right.task.priority) ||
      cadenceScore(rightState) - cadenceScore(leftState) ||
      configuredOrder(left) - configuredOrder(right);
    if (result !== 0) return result;
  } else {
    const result = configuredOrder(left) - configuredOrder(right);
    if (result !== 0) return result;
  }
  return left.task.orderKey.localeCompare(right.task.orderKey) || left.task.id.localeCompare(right.task.id);
}

function configuredOrder(row: ThirdSpaceDashboardRow): number {
  return row.configuredOrder ?? Number.MAX_SAFE_INTEGER;
}

function cadenceScore(state: ExecutionState): number {
  const score = state.cadence?.score;
  return typeof score === "number" && Number.isFinite(score) ? score : 0;
}

function priorityRank(priority: string): number {
  return ({ P1: 1, P2: 2, P3: 3, P4: 4 } as Record<string, number>)[priority] ?? 3;
}

function timelineBand(state: ExecutionState): number {
  if (state.done === true) return 6;
  if (state.dependencyBlocked === true || state.unavailable === true) return 5;
  if (state.hardOverdue === true) return 0;
  if (state.attentionOverdue === true || state.targetOverdue === true) return 1;
  if (state.attentionSoon === true) return 2;
  if (state.actionable === true) return 3;
  return 4;
}

export function normalizeExecutionStateSnapshot(raw: unknown): ExecutionStateSnapshot | null {
  if (!isRecord(raw) || raw.version !== 1 || typeof raw.generatedAt !== "string") return null;
  if (!isRecord(raw.states)) return null;
  const states = new Map<string, ExecutionState>();
  for (const [key, value] of Object.entries(raw.states)) {
    if (!isRecord(value)) return null;
    const cadence = isRecord(value.cadence) && typeof value.cadence.score === "number"
      ? { score: value.cadence.score }
      : undefined;
    states.set(key, {
      ...boolean(value.actionable, "actionable"),
      ...boolean(value.done, "done"),
      ...boolean(value.unavailable, "unavailable"),
      ...boolean(value.dependencyBlocked, "dependencyBlocked"),
      ...boolean(value.hardOverdue, "hardOverdue"),
      ...boolean(value.attentionOverdue, "attentionOverdue"),
      ...boolean(value.targetOverdue, "targetOverdue"),
      ...boolean(value.attentionSoon, "attentionSoon"),
      ...(cadence === undefined ? {} : { cadence }),
    });
  }
  return { version: 1, generatedAt: raw.generatedAt, states };
}

function boolean(value: unknown, key: string): Record<string, boolean> {
  return typeof value === "boolean" ? { [key]: value } : {};
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
