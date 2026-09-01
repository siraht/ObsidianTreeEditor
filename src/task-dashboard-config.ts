import type {
  DashboardFilter,
  DashboardSort,
  EmployeeSortMode,
  GenericDashboardSpec,
  ThirdSpaceDashboardSpec,
} from "./task-dashboard-engine.ts";

export type DashboardSpec = GenericDashboardSpec | ThirdSpaceDashboardSpec;

export interface DashboardConfigResult {
  spec: DashboardSpec | null;
  issues: string[];
}

export const DEFAULT_THIRD_SPACE_DASHBOARD: ThirdSpaceDashboardSpec = {
  kind: "third-space-week",
  fields: ["category", "priority", "hands_on_minutes"],
  showEmpty: false,
  sortMode: "configured",
  executionStatePath: ".third-space/current-run.json",
};

export function dashboardSpecData(spec: DashboardSpec): Record<string, unknown> {
  if (spec.kind === "third-space-week") {
    return {
      preset: "third-space-week",
      fields: spec.fields,
      sort: spec.sortMode,
      showEmpty: spec.showEmpty,
      executionState: spec.executionStatePath,
    };
  }
  return {
    preset: "generic",
    source: spec.source,
    ...(spec.filters.length === 0 ? {} : { filters: spec.filters }),
    groupBy: spec.groupBy,
    groupOrder: spec.groupOrder,
    multiValueGroups: spec.multiValueGroups,
    sort: spec.sort,
    fields: spec.fields,
  };
}

const FILTER_OPERATORS = new Set<DashboardFilter["operator"]>([
  "equals",
  "notEquals",
  "contains",
  "exists",
]);
const SORT_MODES = new Set<EmployeeSortMode>(["configured", "timeline", "impact"]);

export function normalizeDashboardConfig(raw: unknown): DashboardConfigResult {
  if (!isRecord(raw)) return { spec: null, issues: ["Dashboard configuration must be a YAML object."] };
  const preset = text(raw.preset, "third-space-week");
  return preset === "third-space-week" ? normalizeThirdSpace(raw) : normalizeGeneric(raw, preset);
}

function normalizeThirdSpace(raw: Record<string, unknown>): DashboardConfigResult {
  const issues: string[] = [];
  const sortMode = text(raw.sort, DEFAULT_THIRD_SPACE_DASHBOARD.sortMode);
  if (!SORT_MODES.has(sortMode as EmployeeSortMode)) {
    issues.push("Third Space sort must be configured, timeline, or impact.");
  }
  const executionStatePath = text(
    raw.executionState,
    DEFAULT_THIRD_SPACE_DASHBOARD.executionStatePath,
  );
  if (executionStatePath.startsWith("/") || executionStatePath.includes("..")) {
    issues.push("Execution-state path must stay inside the vault.");
  }
  return {
    spec: issues.length > 0
      ? null
      : {
          kind: "third-space-week",
          fields: stringList(raw.fields, DEFAULT_THIRD_SPACE_DASHBOARD.fields),
          showEmpty: raw.showEmpty === true,
          sortMode: sortMode as EmployeeSortMode,
          executionStatePath,
        },
    issues,
  };
}

function normalizeGeneric(
  raw: Record<string, unknown>,
  preset: string,
): DashboardConfigResult {
  const issues: string[] = [];
  if (preset !== "generic") issues.push(`Unknown dashboard preset: ${preset}.`);
  const source = text(raw.source);
  if (source === "" || source.startsWith("/") || source.includes("..")) {
    issues.push("Generic dashboards require a source folder inside the vault.");
  }
  const filters = normalizeFilters(raw.filters, issues);
  const sort = normalizeSort(raw.sort, issues);
  const groupBy = raw.groupBy === null || raw.groupBy === undefined
    ? null
    : text(raw.groupBy);
  if (groupBy === "") issues.push("groupBy must be a property name or null.");
  return {
    spec: issues.length > 0
      ? null
      : {
          kind: "generic",
          source,
          filters,
          groupBy,
          groupOrder: stringList(raw.groupOrder),
          multiValueGroups: raw.multiValueGroups === true,
          sort,
          fields: stringList(raw.fields),
        },
    issues,
  };
}

function normalizeFilters(raw: unknown, issues: string[]): DashboardFilter[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.push("filters must be a list.");
    return [];
  }
  return raw.flatMap((candidate, index): DashboardFilter[] => {
    if (!isRecord(candidate)) {
      issues.push(`Filter ${index + 1} must be an object.`);
      return [];
    }
    const field = text(candidate.field);
    const operator = text(candidate.operator);
    if (field === "" || !FILTER_OPERATORS.has(operator as DashboardFilter["operator"])) {
      issues.push(`Filter ${index + 1} needs a field and valid operator.`);
      return [];
    }
    return [{
      field,
      operator: operator as DashboardFilter["operator"],
      ...(Object.hasOwn(candidate, "value") ? { value: candidate.value } : {}),
    }];
  });
}

function normalizeSort(raw: unknown, issues: string[]): DashboardSort[] {
  if (raw === undefined) return [];
  const candidates = Array.isArray(raw) ? raw : [raw];
  return candidates.flatMap((candidate, index): DashboardSort[] => {
    if (typeof candidate === "string" && candidate.trim() !== "") {
      return [{ field: candidate.trim(), direction: "asc" }];
    }
    if (!isRecord(candidate)) {
      issues.push(`Sort ${index + 1} must be a field name or object.`);
      return [];
    }
    const field = text(candidate.field);
    const direction = text(candidate.direction, "asc");
    if (field === "" || (direction !== "asc" && direction !== "desc")) {
      issues.push(`Sort ${index + 1} needs a field and asc/desc direction.`);
      return [];
    }
    return [{ field, direction }];
  });
}

function stringList(raw: unknown, fallback: readonly string[] = []): string[] {
  if (raw === undefined) return [...fallback];
  return Array.isArray(raw)
    ? [...new Set(raw.filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "").map((entry) => entry.trim()))]
    : [...fallback];
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
