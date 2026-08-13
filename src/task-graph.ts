export const THIRD_SPACE_TASK_TYPE = "third-space-task";
export const THIRD_SPACE_CHECKLIST_TYPE = "third-space-checklist";

export interface ProfileAssignment {
  included: boolean;
  order: number | null;
  inherited?: boolean;
  excluded?: boolean;
}

export interface OccurrenceSchedule {
  availableLocalTime: string | null;
  targetLocalTime: string | null;
  hardDeadlineLocalTime: string | null;
  handsOnMinutes: number | null;
  elapsedMinutes: number | null;
  dependencyOccurrenceKeys: string[];
}

export interface TaskGraphNode {
  id: string;
  path: string;
  title: string;
  parentId: string | null;
  nodeKind: string;
  category: string;
  priority: string;
  countsTowardProgress: boolean;
  handsOnMinutes: number | null;
  elapsedMinutes: number | null;
  seasonStart: string | null;
  seasonEnd: string | null;
  managerNotes: string;
  assignments: Record<string, ProfileAssignment>;
  occurrenceSchedules: Record<string, OccurrenceSchedule>;
  dependencies: string[];
  taskId: string;
  subtaskPath: string;
  actionKind: string;
  targetIds: string[];
  objectIds: string[];
  toolIds: string[];
  supplyIds: string[];
  sopIds: string[];
  conditionIds: string[];
  archived: boolean;
  orderKey: string;
  version: number;
  identityStatus: string;
  protectedSource: Record<string, unknown>;
}

export interface ChecklistProfile {
  key: string;
  path: string;
  label: string;
  shortLabel: string;
  family: string;
  days: number[];
  inheritsFrom: string | null;
  configurationOnly: boolean;
}

export interface TaskGraphEdge {
  id: string;
  source: string;
  target: string;
  kind: "task" | "occurrence";
  profileKey: string | null;
  sourceProfileKey: string | null;
}

export interface TaskGraph {
  nodes: TaskGraphNode[];
  profiles: ChecklistProfile[];
  edges: TaskGraphEdge[];
  issues: GraphIssue[];
}

export interface GraphIssue {
  code:
    | "task.id.missing"
    | "task.id.duplicate"
    | "task.identity.unresolved"
    | "task.parent.missing"
    | "dependency.target.missing"
    | "dependency.source.missing"
    | "dependency.self"
    | "dependency.cycle"
    | "occurrence.profile.missing";
  message: string;
  nodeId?: string;
}

export interface NoteRecord {
  path: string;
  frontmatter: Readonly<Record<string, unknown>>;
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function nullableText(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function nullableNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function texts(value: unknown): string[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((entry): entry is string => typeof entry === "string" && entry !== ""))]
    : [];
}

function parseAssignments(value: unknown): Record<string, ProfileAssignment> {
  return Object.fromEntries(
    Object.entries(record(value)).map(([key, raw]) => {
      const source = record(raw);
      return [
        key,
        {
          included: source.included === true,
          order: nullableNumber(source.order),
          ...(source.inherited === true ? { inherited: true } : {}),
          ...(source.excluded === true ? { excluded: true } : {}),
        },
      ];
    }),
  );
}

function parseOccurrenceSchedules(value: unknown): Record<string, OccurrenceSchedule> {
  return Object.fromEntries(
    Object.entries(record(value)).map(([key, raw]) => {
      const source = record(raw);
      return [
        key,
        {
          availableLocalTime: nullableText(source.available_local_time ?? source.availableLocalTime),
          targetLocalTime: nullableText(source.target_local_time ?? source.targetLocalTime),
          hardDeadlineLocalTime: nullableText(
            source.hard_deadline_local_time ?? source.hardDeadlineLocalTime,
          ),
          handsOnMinutes: nullableNumber(source.hands_on_minutes ?? source.handsOnMinutes),
          elapsedMinutes: nullableNumber(source.elapsed_minutes ?? source.elapsedMinutes),
          dependencyOccurrenceKeys: texts(
            source.dependency_occurrence_keys ?? source.dependencyOccurrenceKeys,
          ),
        },
      ];
    }),
  );
}

export function taskFromNote(note: NoteRecord): TaskGraphNode | null {
  const source = note.frontmatter;
  if (source.third_space_type !== THIRD_SPACE_TASK_TYPE) return null;
  const id = text(source.task_id);
  return {
    id,
    path: note.path,
    title: text(source.title, id),
    parentId: nullableText(source.parent_task_id),
    nodeKind: text(source.node_kind, "task"),
    category: text(source.category, "Unclassified"),
    priority: text(source.priority, "P3"),
    countsTowardProgress: source.counts_toward_progress !== false,
    handsOnMinutes: nullableNumber(source.hands_on_minutes),
    elapsedMinutes: nullableNumber(source.elapsed_minutes),
    seasonStart: nullableText(source.season_start),
    seasonEnd: nullableText(source.season_end),
    managerNotes: text(source.manager_notes),
    assignments: parseAssignments(source.assignments),
    occurrenceSchedules: parseOccurrenceSchedules(source.occurrence_schedules),
    dependencies: texts(source.dependencies),
    taskId: text(source.canonical_task_id, id),
    subtaskPath: text(source.subtask_path),
    actionKind: text(source.action_kind),
    targetIds: texts(source.target_ids),
    objectIds: texts(source.object_ids),
    toolIds: texts(source.tool_ids),
    supplyIds: texts(source.supply_ids),
    sopIds: texts(source.sop_ids),
    conditionIds: texts(source.condition_ids),
    archived: source.archived === true,
    orderKey: text(source.order_key),
    version: nullableNumber(source.node_version) ?? 1,
    identityStatus: text(source.identity_status, "resolved"),
    protectedSource: record(source.protected_source),
  };
}

export function checklistFromNote(note: NoteRecord): ChecklistProfile | null {
  const source = note.frontmatter;
  if (source.third_space_type !== THIRD_SPACE_CHECKLIST_TYPE) return null;
  return {
    key: text(source.profile_key),
    path: note.path,
    label: text(source.label, text(source.profile_key)),
    shortLabel: text(source.short_label, text(source.profile_key)),
    family: text(source.family),
    days: Array.isArray(source.days)
      ? source.days.filter((entry): entry is number => Number.isInteger(entry))
      : [],
    inheritsFrom: nullableText(source.inherits_from),
    configurationOnly: source.configuration_only === true,
  };
}

export function occurrenceEdgeId(
  source: string,
  target: string,
  profileKey: string,
  sourceProfileKey = profileKey,
): string {
  return `occurrence:${sourceProfileKey}:${source}->${profileKey}:${target}`;
}

export function buildTaskGraph(notes: readonly NoteRecord[]): TaskGraph {
  const nodes = notes.flatMap((note) => {
    const task = taskFromNote(note);
    return task === null ? [] : [task];
  });
  const profiles = notes.flatMap((note) => {
    const checklist = checklistFromNote(note);
    return checklist === null ? [] : [checklist];
  });
  const issues: GraphIssue[] = [];
  const byId = new Map<string, TaskGraphNode>();
  for (const node of nodes) {
    if (node.id === "") {
      issues.push({ code: "task.id.missing", message: `${node.path} has no task_id.` });
      continue;
    }
    if (byId.has(node.id)) {
      issues.push({
        code: "task.id.duplicate",
        message: `Task ID ${node.id} appears more than once.`,
        nodeId: node.id,
      });
    }
    byId.set(node.id, node);
    if (node.identityStatus !== "resolved") {
      issues.push({
        code: "task.identity.unresolved",
        message: `${node.title} needs a canonical task identity before publication.`,
        nodeId: node.id,
      });
    }
  }
  const profileKeys = new Set(profiles.map((profile) => profile.key));
  const edges: TaskGraphEdge[] = [];
  for (const node of nodes) {
    if (node.parentId !== null && !byId.has(node.parentId)) {
      issues.push({
        code: "task.parent.missing",
        message: `${node.title} refers to missing parent ${node.parentId}.`,
        nodeId: node.id,
      });
    }
    for (const source of node.dependencies) {
      if (!byId.has(source)) {
        issues.push({
          code: "dependency.source.missing",
          message: `${node.title} depends on missing task ${source}.`,
          nodeId: node.id,
        });
        continue;
      }
      if (source === node.id) {
        issues.push({
          code: "dependency.self",
          message: `${node.title} cannot depend on itself.`,
          nodeId: node.id,
        });
        continue;
      }
      edges.push({
        id: `task:${source}->${node.id}`,
        source,
        target: node.id,
        kind: "task",
        profileKey: null,
        sourceProfileKey: null,
      });
    }
    for (const [profileKey, schedule] of Object.entries(node.occurrenceSchedules)) {
      if (!profileKeys.has(profileKey)) {
        issues.push({
          code: "occurrence.profile.missing",
          message: `${node.title} has timing for unknown profile ${profileKey}.`,
          nodeId: node.id,
        });
      }
      for (const key of schedule.dependencyOccurrenceKeys) {
        const separator = key.indexOf(":");
        const sourceProfile = separator < 0 ? "" : key.slice(0, separator);
        const source = separator < 0 ? key : key.slice(separator + 1);
        if (!byId.has(source)) {
          issues.push({
            code: "dependency.source.missing",
            message: `${profileKey}:${node.id} depends on missing occurrence ${key}.`,
            nodeId: node.id,
          });
          continue;
        }
        if (!profileKeys.has(sourceProfile)) {
          issues.push({
            code: "occurrence.profile.missing",
            message: `${profileKey}:${node.id} depends on unknown profile occurrence ${key}.`,
            nodeId: node.id,
          });
          continue;
        }
        if (source === node.id) {
          issues.push({
            code: "dependency.self",
            message: `${profileKey}:${node.id} cannot depend on itself.`,
            nodeId: node.id,
          });
          continue;
        }
        edges.push({
          id: occurrenceEdgeId(source, node.id, profileKey, sourceProfile),
          source,
          target: node.id,
          kind: "occurrence",
          profileKey,
          sourceProfileKey: sourceProfile,
        });
      }
    }
  }
  if (hasDependencyCycle(nodes.map((node) => node.id), edges)) {
    issues.push({ code: "dependency.cycle", message: "The dependency graph contains a cycle." });
  }
  return { nodes, profiles, edges, issues };
}

export function hasDependencyCycle(
  nodeIds: readonly string[],
  edges: readonly Pick<TaskGraphEdge, "source" | "target">[],
  candidate?: Pick<TaskGraphEdge, "source" | "target">,
): boolean {
  const outgoing = new Map<string, string[]>();
  for (const edge of candidate === undefined ? edges : [...edges, candidate]) {
    const targets = outgoing.get(edge.source) ?? [];
    targets.push(edge.target);
    outgoing.set(edge.source, targets);
  }
  const state = new Map<string, 0 | 1 | 2>();
  const visit = (id: string): boolean => {
    if (state.get(id) === 1) return true;
    if (state.get(id) === 2) return false;
    state.set(id, 1);
    for (const target of outgoing.get(id) ?? []) if (visit(target)) return true;
    state.set(id, 2);
    return false;
  };
  return nodeIds.some((id) => visit(id));
}

export function visibleChecklistKeys(node: TaskGraphNode): string[] {
  return Object.entries(node.assignments)
    .filter(([, assignment]) => assignment.included || assignment.excluded)
    .sort(([, left], [, right]) => (left.order ?? Number.MAX_SAFE_INTEGER) - (right.order ?? Number.MAX_SAFE_INTEGER))
    .map(([key]) => key);
}
