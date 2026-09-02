import { bytesToHex } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import type { TaskGraph, TaskGraphNode } from "./task-graph.ts";
import { buildTaskGraph } from "./task-graph.ts";
import { resolveAssignment, THIRD_SPACE_PROFILES } from "./third-space-profiles.ts";

export interface OutlineNodeSource {
  id: string;
  parentId: string | null;
  orderKey: string;
  title: string;
  kind: string;
  version: number;
  archived?: boolean;
  fields: Record<string, unknown>;
}

export interface OutlineDocumentSource {
  id: string;
  schemaId: string;
  baseRevision: number;
  draftRevision: number;
  nodes: OutlineNodeSource[];
}

export interface OpsSyncManifest {
  formatVersion: 1;
  sourceSystem: "third-space-ops";
  opsSchemaVersion: number;
  opsRevision: number;
  treeDraftId: string | null;
  treeDraftRevision: number;
  sourceChecksum: string;
  pulledAt: string;
  taskCount: number;
  profileCount: number;
}

export interface ChecklistConfigurationRow {
  rowId: string;
  parentRowId: string;
  level: number;
  nodeType: string;
  category: string;
  taskId: string;
  subtaskPath: string;
  taskName: string;
  actionKind: string;
  targetIds: string;
  priority: string;
  countsTowardProgress: boolean;
  estimatedMinutes: number | null;
  elapsedMinutes?: number | null;
  seasonStart?: string;
  seasonEnd?: string;
  managerNotes: string;
  assignments: Record<string, number | null | "exclude">;
  archived?: boolean;
  [key: string]: unknown;
}

export interface ChecklistOccurrenceSchedule {
  occurrenceKey: string;
  rowId: string;
  profileKey: string;
  profileLabel: string;
  taskName: string;
  parentOccurrenceKey: string | null;
  configuredOrder: number;
  days: number[];
  availableLocalTime: string | null;
  targetLocalTime: string | null;
  hardDeadlineLocalTime: string | null;
  handsOnMinutes: number | null;
  elapsedMinutes: number | null;
  dependencyOccurrenceKeys: string[];
}

export interface OpsPublication {
  schemaVersion: number;
  sourceSystem: "obsidian-tree-editor";
  sourceRevision: number;
  sourceChecksum: string;
  publishedAt: string;
  publishedBy: string;
  expectedOpsRevision: number;
  profiles: string[];
  rows: ChecklistConfigurationRow[];
  occurrenceSchedules: ChecklistOccurrenceSchedule[];
}

export interface OpsTransportOptions {
  url: string;
  token: string;
  publish: boolean;
  fetcher: typeof fetch;
}

export interface OpsTransportResult {
  liveRevision: number;
  preview: Record<string, unknown>;
  published: boolean;
  publicationResponse: string | null;
}

const KNOWN_ROW_KEYS = new Set([
  "rowId",
  "parentRowId",
  "level",
  "nodeType",
  "category",
  "taskId",
  "subtaskPath",
  "taskName",
  "actionKind",
  "targetIds",
  "priority",
  "countsTowardProgress",
  "estimatedMinutes",
  "elapsedMinutes",
  "seasonStart",
  "seasonEnd",
  "managerNotes",
  "assignments",
  "archived",
  "objectIds",
  "toolIds",
  "supplyIds",
  "sopIds",
  "conditionIds",
]);

function object(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string" && entry !== "")
    : [];
}

function references(value: unknown): string[] {
  if (Array.isArray(value)) return strings(value);
  return text(value)
    .split(/[;,]/u)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function configurationToDocument(
  source: {
    schemaVersion: number;
    revision: number;
    rows: Record<string, unknown>[];
    occurrenceSchedules?: Record<string, unknown>[];
  },
  documentId = "third-space-ops",
): OutlineDocumentSource {
  const siblingIndexes = new Map<string, number>();
  const schedules = source.occurrenceSchedules ?? [];
  const nodes = source.rows.map((row): OutlineNodeSource => {
    const id = text(row.rowId);
    const parentId = typeof row.parentRowId === "string" && row.parentRowId ? row.parentRowId : null;
    const siblingKey = parentId ?? "__root__";
    const index = siblingIndexes.get(siblingKey) ?? 0;
    siblingIndexes.set(siblingKey, index + 1);
    const assignmentSource = object(row.assignments);
    const assignments = Object.fromEntries(
      THIRD_SPACE_PROFILES.map((profile) => {
        const raw = assignmentSource[profile.key];
        return [
          profile.key,
          {
            included: typeof raw === "number" && Number.isInteger(raw),
            order: typeof raw === "number" && Number.isInteger(raw) ? raw : null,
            ...(raw === "exclude" ? { excluded: true } : {}),
          },
        ];
      }),
    );
    const occurrenceSchedules = Object.fromEntries(
      schedules
        .filter((schedule) => schedule.rowId === id)
        .map((schedule) => [
          text(schedule.profileKey),
          {
            availableLocalTime: typeof schedule.availableLocalTime === "string" ? schedule.availableLocalTime : null,
            targetLocalTime: typeof schedule.targetLocalTime === "string" ? schedule.targetLocalTime : null,
            hardDeadlineLocalTime:
              typeof schedule.hardDeadlineLocalTime === "string" ? schedule.hardDeadlineLocalTime : null,
            handsOnMinutes: typeof schedule.handsOnMinutes === "number" ? schedule.handsOnMinutes : null,
            elapsedMinutes: typeof schedule.elapsedMinutes === "number" ? schedule.elapsedMinutes : null,
            dependencyOccurrenceKeys: strings(schedule.dependencyOccurrenceKeys),
          },
        ]),
    );
    return {
      id,
      parentId,
      orderKey: `a${String(index).padStart(6, "0")}`,
      title: text(row.taskName, id),
      kind: text(row.nodeType, "task"),
      version: 1,
      ...(row.archived === true ? { archived: true } : {}),
      fields: {
        category: text(row.category, "Unclassified"),
        priority: text(row.priority, "P3"),
        countsTowardProgress: row.countsTowardProgress !== false,
        estimatedMinutes: typeof row.estimatedMinutes === "number" ? row.estimatedMinutes : null,
        elapsedMinutes: typeof row.elapsedMinutes === "number" ? row.elapsedMinutes : null,
        seasonStart: typeof row.seasonStart === "string" && row.seasonStart ? row.seasonStart : null,
        seasonEnd: typeof row.seasonEnd === "string" && row.seasonEnd ? row.seasonEnd : null,
        managerNotes: text(row.managerNotes),
        assignments,
        occurrenceSchedules,
        taskId: text(row.taskId, id),
        subtaskPath: text(row.subtaskPath),
        actionKind: text(row.actionKind),
        targetIds: references(row.targetIds),
        objectIds: references(row.objectIds),
        toolIds: references(row.toolIds),
        supplyIds: references(row.supplyIds),
        sopIds: references(row.sopIds),
        conditionIds: references(row.conditionIds),
        identityStatus: "resolved",
        protectedSource: Object.fromEntries(
          Object.entries(row).filter(([key]) => !KNOWN_ROW_KEYS.has(key)),
        ),
      },
    };
  });
  return {
    id: documentId,
    schemaId: `third-space.checklist.v${source.schemaVersion}`,
    baseRevision: source.revision,
    draftRevision: 0,
    nodes,
  };
}

function snakeSchedule(value: unknown): Record<string, unknown> {
  const schedule = object(value);
  return {
    available_local_time: schedule.availableLocalTime ?? null,
    target_local_time: schedule.targetLocalTime ?? null,
    hard_deadline_local_time: schedule.hardDeadlineLocalTime ?? null,
    hands_on_minutes: schedule.handsOnMinutes ?? null,
    elapsed_minutes: schedule.elapsedMinutes ?? null,
    dependency_occurrence_keys: strings(schedule.dependencyOccurrenceKeys),
  };
}

export function taskFrontmatter(node: OutlineNodeSource, manifest: OpsSyncManifest): Record<string, unknown> {
  const fields = node.fields;
  return {
    third_space_type: "third-space-task",
    task_id: node.id,
    title: node.title,
    node_kind: node.kind,
    parent_task_id: node.parentId,
    order_key: node.orderKey,
    node_version: node.version,
    archived: node.archived === true,
    category: fields.category ?? "Unclassified",
    priority: fields.priority ?? "P3",
    counts_toward_progress: fields.countsTowardProgress !== false,
    hands_on_minutes: fields.estimatedMinutes ?? null,
    elapsed_minutes: fields.elapsedMinutes ?? null,
    season_start: fields.seasonStart ?? null,
    season_end: fields.seasonEnd ?? null,
    manager_notes: fields.managerNotes ?? "",
    assignments: fields.assignments ?? {},
    occurrence_schedules: Object.fromEntries(
      Object.entries(object(fields.occurrenceSchedules)).map(([key, schedule]) => [key, snakeSchedule(schedule)]),
    ),
    dependencies: [],
    canonical_task_id: fields.taskId ?? node.id,
    subtask_path: fields.subtaskPath ?? "",
    action_kind: fields.actionKind ?? "",
    target_ids: strings(fields.targetIds),
    object_ids: strings(fields.objectIds),
    tool_ids: strings(fields.toolIds),
    supply_ids: strings(fields.supplyIds),
    sop_ids: strings(fields.sopIds),
    condition_ids: strings(fields.conditionIds),
    identity_status: fields.identityStatus ?? "resolved",
    protected_source: fields.protectedSource ?? {},
    ops_revision: manifest.opsRevision,
    ops_source_checksum: manifest.sourceChecksum,
  };
}

export function taskPath(node: Pick<OutlineNodeSource, "id" | "fields">): string {
  const category = text(node.fields.category, "Unclassified")
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]+/gu, "-")
    .replace(/^-|-$/gu, "") || "Unclassified";
  const stable = node.id.replace(/[^A-Za-z0-9._-]+/gu, "--").replace(/-+/gu, "-");
  return `Tasks/${category}/${stable}.md`;
}

export function sourceChecksum(document: OutlineDocumentSource): string {
  return checksum(JSON.stringify(document));
}

function checksum(value: string): string {
  return bytesToHex(sha256(new TextEncoder().encode(value)));
}

function assignmentRecord(value: unknown): Record<string, { included: boolean; order: number | null; excluded?: boolean }> {
  return Object.fromEntries(
    Object.entries(object(value)).map(([key, raw]) => {
      const source = object(raw);
      return [
        key,
        {
          included: source.included === true,
          order: typeof source.order === "number" && Number.isInteger(source.order) ? source.order : null,
          ...(source.excluded === true ? { excluded: true } : {}),
        },
      ];
    }),
  );
}

export function outlineDocumentFromGraph(graph: TaskGraph, base: OutlineDocumentSource): OutlineDocumentSource {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const original = new Map(base.nodes.map((node) => [node.id, node]));
  const nodes = graph.nodes.map((node): OutlineNodeSource => {
    const source = original.get(node.id);
    return {
      id: node.id,
      parentId: node.parentId,
      orderKey: node.orderKey || source?.orderKey || "a0",
      title: node.title,
      kind: node.nodeKind,
      version: node.version,
      ...(node.archived ? { archived: true } : {}),
      fields: {
        category: node.category,
        priority: node.priority,
        countsTowardProgress: node.countsTowardProgress,
        estimatedMinutes: node.handsOnMinutes,
        elapsedMinutes: node.elapsedMinutes,
        seasonStart: node.seasonStart,
        seasonEnd: node.seasonEnd,
        managerNotes: node.managerNotes,
        assignments: structuredClone(node.assignments),
        occurrenceSchedules: Object.fromEntries(
          Object.entries(node.occurrenceSchedules).map(([key, schedule]) => [
            key,
            {
              availableLocalTime: schedule.availableLocalTime,
              targetLocalTime: schedule.targetLocalTime,
              hardDeadlineLocalTime: schedule.hardDeadlineLocalTime,
              handsOnMinutes: schedule.handsOnMinutes,
              elapsedMinutes: schedule.elapsedMinutes,
              dependencyOccurrenceKeys: [...schedule.dependencyOccurrenceKeys],
            },
          ]),
        ),
        taskId: node.taskId,
        subtaskPath: node.subtaskPath,
        actionKind: node.actionKind,
        targetIds: [...node.targetIds],
        objectIds: [...node.objectIds],
        toolIds: [...node.toolIds],
        supplyIds: [...node.supplyIds],
        sopIds: [...node.sopIds],
        conditionIds: [...node.conditionIds],
        identityStatus: node.identityStatus,
        protectedSource: structuredClone(node.protectedSource),
      },
    };
  });
  if (nodes.some((node) => !byId.has(node.id))) throw new Error("Graph reconstruction lost a task identity.");
  return { ...structuredClone(base), nodes };
}

function depths(document: OutlineDocumentSource): Map<string, number> {
  const byId = new Map(document.nodes.map((node) => [node.id, node]));
  const result = new Map<string, number>();
  const depth = (node: OutlineNodeSource, visited = new Set<string>()): number => {
    if (node.parentId === null) return 1;
    if (visited.has(node.id)) return 1;
    const parent = byId.get(node.parentId);
    return parent === undefined ? 1 : depth(parent, new Set(visited).add(node.id)) + 1;
  };
  for (const node of document.nodes) result.set(node.id, depth(node));
  return result;
}

export function documentToRows(document: OutlineDocumentSource): ChecklistConfigurationRow[] {
  const levels = depths(document);
  return document.nodes.map((node) => {
    const fields = node.fields;
    const protectedSource = structuredClone(object(fields.protectedSource));
    return {
      ...protectedSource,
      rowId: node.id,
      parentRowId: node.parentId ?? "",
      level: levels.get(node.id) ?? 1,
      nodeType: node.kind,
      category: text(fields.category, "Unclassified"),
      taskId: text(fields.taskId, node.id),
      subtaskPath: text(fields.subtaskPath),
      taskName: node.title,
      actionKind: text(fields.actionKind),
      targetIds: strings(fields.targetIds).join(";"),
      priority: text(fields.priority, "P3"),
      countsTowardProgress: fields.countsTowardProgress !== false,
      estimatedMinutes: typeof fields.estimatedMinutes === "number" ? fields.estimatedMinutes : null,
      ...(typeof fields.elapsedMinutes === "number" ? { elapsedMinutes: fields.elapsedMinutes } : {}),
      ...(typeof fields.seasonStart === "string" && fields.seasonStart ? { seasonStart: fields.seasonStart } : {}),
      ...(typeof fields.seasonEnd === "string" && fields.seasonEnd ? { seasonEnd: fields.seasonEnd } : {}),
      managerNotes: text(fields.managerNotes),
      assignments: Object.fromEntries(
        THIRD_SPACE_PROFILES.map((profile) => {
          const assignment = object(object(fields.assignments)[profile.key]);
          return [
            profile.key,
            assignment.excluded === true
              ? "exclude"
              : assignment.included === true && Number.isInteger(assignment.order)
                ? (assignment.order as number)
                : null,
          ];
        }),
      ),
      ...(strings(fields.objectIds).length ? { objectIds: strings(fields.objectIds) } : {}),
      ...(strings(fields.toolIds).length ? { toolIds: strings(fields.toolIds) } : {}),
      ...(strings(fields.supplyIds).length ? { supplyIds: strings(fields.supplyIds) } : {}),
      ...(strings(fields.sopIds).length ? { sopIds: strings(fields.sopIds) } : {}),
      ...(strings(fields.conditionIds).length ? { conditionIds: strings(fields.conditionIds) } : {}),
      ...(node.archived ? { archived: true } : {}),
    };
  });
}

export function documentToOccurrenceSchedules(document: OutlineDocumentSource): ChecklistOccurrenceSchedule[] {
  const byId = new Map(document.nodes.map((node) => [node.id, node]));
  const schedules: ChecklistOccurrenceSchedule[] = [];
  for (const profile of THIRD_SPACE_PROFILES.filter((candidate) => !candidate.configurationOnly)) {
    for (const node of document.nodes.filter((candidate) => candidate.archived !== true)) {
      const assignments = assignmentRecord(node.fields.assignments);
      const assignment = resolveAssignment(assignments, profile.key);
      if (!assignment.included || !Number.isInteger(assignment.order)) continue;
      const configured = object(object(node.fields.occurrenceSchedules)[profile.key]);
      const parent = node.parentId === null ? undefined : byId.get(node.parentId);
      schedules.push({
        occurrenceKey: `${profile.key}:${node.id}`,
        rowId: node.id,
        profileKey: profile.key,
        profileLabel: profile.label,
        taskName: node.title,
        parentOccurrenceKey: parent === undefined ? null : `${profile.key}:${parent.id}`,
        configuredOrder: assignment.order as number,
        days: [...profile.days],
        availableLocalTime: typeof configured.availableLocalTime === "string" ? configured.availableLocalTime : null,
        targetLocalTime: typeof configured.targetLocalTime === "string" ? configured.targetLocalTime : null,
        hardDeadlineLocalTime: typeof configured.hardDeadlineLocalTime === "string" ? configured.hardDeadlineLocalTime : null,
        handsOnMinutes: typeof configured.handsOnMinutes === "number" ? configured.handsOnMinutes : null,
        elapsedMinutes: typeof configured.elapsedMinutes === "number" ? configured.elapsedMinutes : null,
        dependencyOccurrenceKeys: strings(configured.dependencyOccurrenceKeys),
      });
    }
  }
  const order = new Map(THIRD_SPACE_PROFILES.map((profile, index) => [profile.key, index]));
  return schedules.sort(
    (left, right) =>
      (order.get(left.profileKey) ?? 0) - (order.get(right.profileKey) ?? 0) ||
      left.configuredOrder - right.configuredOrder ||
      left.rowId.localeCompare(right.rowId),
  );
}

export function createPublication(
  document: OutlineDocumentSource,
  manifest: OpsSyncManifest,
  publishedBy: string,
  now = new Date().toISOString(),
): OpsPublication {
  const rows = documentToRows(document);
  const occurrenceSchedules = documentToOccurrenceSchedules(document);
  const payload = { rows, occurrenceSchedules };
  return {
    schemaVersion: manifest.opsSchemaVersion,
    sourceSystem: "obsidian-tree-editor",
    sourceRevision: manifest.treeDraftRevision + 1,
    sourceChecksum: checksum(JSON.stringify(payload)),
    publishedAt: now,
    publishedBy,
    expectedOpsRevision: manifest.opsRevision,
    profiles: THIRD_SPACE_PROFILES.map((profile) => profile.key),
    rows,
    occurrenceSchedules,
  };
}

export async function transportPublication(
  publication: OpsPublication,
  options: OpsTransportOptions,
): Promise<OpsTransportResult> {
  const fetcher = options.fetcher;
  const base = options.url.replace(/\/$/u, "");
  const headers = {
    "Content-Type": "application/json",
    "X-Tree-Editor-Publication-Token": options.token,
  };
  const sourceResponse = await fetcher(`${base}/api/ops/checklist-configuration/tree-editor/source`, { headers });
  if (!sourceResponse.ok) throw new Error(`Could not read live Ops source: HTTP ${sourceResponse.status}.`);
  const live = (await sourceResponse.json()) as { checklistConfiguration?: { revision?: number } };
  const liveRevision = Number(live.checklistConfiguration?.revision);
  if (liveRevision !== publication.expectedOpsRevision) {
    throw new Error(
      `Stale vault: based on Ops revision ${publication.expectedOpsRevision}, live revision is ${liveRevision}. Pull first.`,
    );
  }
  const previewResponse = await fetcher(
    `${base}/api/ops/checklist-configuration/tree-editor/preview`,
    { method: "POST", headers, body: JSON.stringify(publication) },
  );
  const preview = (await previewResponse.json()) as Record<string, unknown>;
  if (!previewResponse.ok || object(preview.result).blocked === true) {
    throw new Error(`Ops preview rejected the vault: ${JSON.stringify(preview)}`);
  }
  if (!options.publish) {
    return { liveRevision, preview, published: false, publicationResponse: null };
  }
  const idempotency = checksum(publication.sourceChecksum).slice(0, 24);
  const response = await fetcher(
    `${base}/api/ops/checklist-configuration/tree-editor/publish`,
    {
      method: "POST",
      headers: { ...headers, "Idempotency-Key": `obsidian-${idempotency}` },
      body: JSON.stringify(publication),
    },
  );
  const publicationResponse = await response.text();
  if (!response.ok) {
    throw new Error(`Ops publication failed: HTTP ${response.status}: ${publicationResponse}`);
  }
  return { liveRevision, preview, published: true, publicationResponse };
}

export function verifyRoundTrip(document: OutlineDocumentSource, manifest: OpsSyncManifest): string[] {
  const notes = document.nodes.map((node) => ({ path: taskPath(node), frontmatter: taskFrontmatter(node, manifest) }));
  const checklistNotes = THIRD_SPACE_PROFILES.map((profile) => ({
    path: profile.path,
    frontmatter: {
      third_space_type: "third-space-checklist",
      profile_key: profile.key,
      label: profile.label,
      short_label: profile.shortLabel,
      family: profile.family,
      days: profile.days,
      inherits_from: profile.inheritsFrom,
      configuration_only: profile.configurationOnly,
    },
  }));
  const graph = buildTaskGraph([...notes, ...checklistNotes]);
  const rebuilt = outlineDocumentFromGraph(graph, document);
  const issues = [...graph.issues.map((issue) => issue.message)];
  const sourceById = new Map(document.nodes.map((node) => [node.id, node]));
  for (const node of rebuilt.nodes) {
    const source = sourceById.get(node.id);
    if (source === undefined) issues.push(`Unexpected rebuilt task ${node.id}.`);
    else if (JSON.stringify(source) !== JSON.stringify(node)) issues.push(`Round-trip mismatch for ${node.id}.`);
  }
  if (rebuilt.nodes.length !== document.nodes.length) issues.push("Round-trip task count changed.");
  return issues;
}

export function profileTasks(document: OutlineDocumentSource, profileKey: string): OutlineNodeSource[] {
  return document.nodes
    .filter((node) => node.archived !== true)
    .map((node) => ({
      node,
      assignment: resolveAssignment(assignmentRecord(node.fields.assignments), profileKey),
    }))
    .filter(({ assignment }) => assignment.included)
    .sort(
      (left, right) =>
        (left.assignment.order ?? Number.MAX_SAFE_INTEGER) -
          (right.assignment.order ?? Number.MAX_SAFE_INTEGER) ||
        left.node.orderKey.localeCompare(right.node.orderKey),
    )
    .map(({ node }) => node);
}

export function nodeFromTaskGraph(node: TaskGraphNode): OutlineNodeSource {
  const graph: TaskGraph = { nodes: [node], profiles: [], edges: [], issues: [] };
  return outlineDocumentFromGraph(graph, {
    id: "single",
    schemaId: "single",
    baseRevision: 0,
    draftRevision: 0,
    nodes: [],
  }).nodes[0]!;
}
