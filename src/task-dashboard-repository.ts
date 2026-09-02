import { normalizePath, TFile, TFolder, type App } from "obsidian";
import type { PropertySchema, PropertyValue } from "./contracts.ts";
import type { DashboardNote, ExecutionStateSnapshot } from "./task-dashboard-engine.ts";
import { normalizeExecutionStateSnapshot } from "./task-dashboard-engine.ts";
import type { TaskGraph } from "./task-graph.ts";
import { TaskGraphRepository } from "./task-graph-repository.ts";
import { withVirtualCalculations } from "./task-dashboard-values.ts";
import { parsePropertyValue } from "./schema.ts";
import { markdownFilesBelow } from "./vault-folders.ts";

export interface TaskDashboardRepositoryOptions {
  schemas: () => readonly PropertySchema[];
  materialize: (
    path: string,
    schema: PropertySchema,
    value: PropertyValue | undefined,
  ) => void;
}

export class TaskDashboardRepository {
  readonly #app: App;
  readonly #taskGraph: TaskGraphRepository;
  readonly #schemas: () => readonly PropertySchema[];
  readonly #materialize: TaskDashboardRepositoryOptions["materialize"];

  constructor(app: App, options: TaskDashboardRepositoryOptions) {
    this.#app = app;
    this.#taskGraph = new TaskGraphRepository(app);
    this.#schemas = options.schemas;
    this.#materialize = options.materialize;
  }

  graph(): TaskGraph {
    return this.#taskGraph.load();
  }

  notes(source: string): DashboardNote[] {
    const root = this.#app.vault.getAbstractFileByPath(normalizePath(source));
    if (!(root instanceof TFolder)) throw new Error(`Dashboard source folder not found: ${source}`);
    return markdownFilesBelow(root).map((file) => {
      const values = this.values(file.path);
      const title = typeof values.title === "string" && values.title.trim() !== ""
        ? values.title
        : file.basename;
      return { path: file.path, title, values };
    });
  }

  values(path: string): Readonly<Record<string, unknown>> {
    const file = this.#app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return {};
    const cached = this.#app.metadataCache.getFileCache(file)?.frontmatter as
      | Record<string, unknown>
      | undefined;
    const { position: _position, ...frontmatter } = cached ?? {};
    const schemas = this.#schemas();
    const values = withVirtualCalculations(frontmatter, schemas);
    for (const schema of schemas) {
      if (schema.calculation?.mode !== "materialized") continue;
      const parsed = parsePropertyValue(schema, calculationValue(schema, values[schema.key]));
      if (parsed.status === "valid") this.#materialize(path, schema, parsed.value);
      else if (parsed.status === "unset") this.#materialize(path, schema, undefined);
    }
    return values;
  }

  async executionState(path: string): Promise<ExecutionStateSnapshot | null> {
    const normalized = normalizePath(path);
    try {
      // Obsidian deliberately omits dot-folders from its TFile index. The
      // companion Ops adapter writes its snapshot below `.third-space`, so
      // read this one explicitly configured path through the vault adapter.
      // This remains vault-relative and does not enumerate any extra files.
      if (!(await this.#app.vault.adapter.exists(normalized))) return null;
      const raw: unknown = JSON.parse(await this.#app.vault.adapter.read(normalized));
      return normalizeExecutionStateSnapshot(raw);
    } catch {
      return null;
    }
  }

  async open(path: string): Promise<void> {
    const file = this.#app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) throw new Error(`Task note not found: ${path}`);
    await this.#app.workspace.getLeaf(false).openFile(file);
  }

  async overrideAssignment(taskId: string, profileKey: string): Promise<void> {
    await this.#taskGraph.overrideAssignment(taskId, profileKey);
  }

  async moveAssignment(
    taskId: string,
    profileKey: string,
    direction: -1 | 1,
  ): Promise<void> {
    await this.#taskGraph.moveAssignment(taskId, profileKey, direction);
  }
}

function calculationValue(schema: PropertySchema, value: unknown): unknown {
  if (schema.kind !== "text" || value === undefined || value === null) return value;
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map((entry) => displayPrimitive(entry)).join(",");
  return value;
}

function displayPrimitive(value: unknown): string {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value) ?? "";
}
