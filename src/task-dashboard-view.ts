import {
  MarkdownRenderChild,
  Notice,
  parseYaml,
  type App,
  type EventRef,
} from "obsidian";
import type { PropertySchema, PropertyValue } from "./contracts.ts";
import { type DashboardSpec, normalizeDashboardConfig } from "./task-dashboard-config.ts";
import {
  projectThirdSpaceWeek,
  queryGenericDashboard,
  type DashboardNote,
  type ThirdSpaceDashboardRow,
} from "./task-dashboard-engine.ts";
import { TaskDashboardRepository } from "./task-dashboard-repository.ts";
import { inferPropertySchema } from "./note-fields.ts";
import type { PropertyMutationCoordinator } from "./mutation-controller.ts";

export interface TaskDashboardViewOptions {
  app: App;
  repository: TaskDashboardRepository;
  mutations: PropertyMutationCoordinator;
  schemas: () => readonly PropertySchema[];
  configure: (
    spec: DashboardSpec,
    availableFields: readonly string[],
  ) => void;
}

export function dashboardSpecFromSource(source: string): ReturnType<typeof normalizeDashboardConfig> {
  try {
    const parsed: unknown = parseYaml(source.trim() === "" ? "{}" : source);
    return normalizeDashboardConfig(parsed);
  } catch (error) {
    return { spec: null, issues: [`Could not parse dashboard YAML: ${String(error)}`] };
  }
}

export class TaskDashboardRenderChild extends MarkdownRenderChild {
  readonly #options: TaskDashboardViewOptions;
  readonly #source: string;
  #spec: DashboardSpec | null = null;
  #timer: number | null = null;
  #statePollTimer: number | null = null;
  #stateSignature: string | null = null;
  #revision = 0;

  constructor(containerEl: HTMLElement, source: string, options: TaskDashboardViewOptions) {
    super(containerEl);
    this.#source = source;
    this.#options = options;
  }

  onload(): void {
    const refresh = (path: string): void => {
      if (this.#affects(path)) this.#scheduleRender();
    };
    this.#event(this.#options.app.metadataCache.on("changed", (file) => refresh(file.path)));
    this.#event(this.#options.app.metadataCache.on("deleted", (file) => refresh(file.path)));
    this.#event(this.#options.app.vault.on("modify", (file) => refresh(file.path)));
    this.#event(this.#options.app.vault.on("delete", (file) => refresh(file.path)));
    this.#event(this.#options.app.vault.on("rename", (file, oldPath) => {
      refresh(oldPath);
      refresh(file.path);
    }));
    this.#statePollTimer = window.setInterval(() => {
      void this.#pollExecutionState();
    }, 1_500);
    void this.#render();
  }

  #event(reference: EventRef): void {
    this.registerEvent(reference);
  }

  #affects(path: string): boolean {
    const spec = this.#spec;
    if (spec === null) return true;
    if (spec.kind === "generic") return path === spec.source || path.startsWith(`${spec.source}/`);
    return path === spec.executionStatePath || path.startsWith("Tasks/") || path.startsWith("Checklists/");
  }

  #scheduleRender(): void {
    if (this.#timer !== null) window.clearTimeout(this.#timer);
    this.#timer = window.setTimeout(() => {
      this.#timer = null;
      void this.#render();
    }, 80);
  }

  async #pollExecutionState(): Promise<void> {
    const spec = this.#spec;
    if (spec?.kind !== "third-space-week" || spec.sortMode === "configured") return;
    const snapshot = await this.#options.repository.executionState(spec.executionStatePath);
    const signature = executionStateSignature(snapshot);
    if (signature === this.#stateSignature) return;
    this.#stateSignature = signature;
    this.#scheduleRender();
  }

  async #render(): Promise<void> {
    const revision = ++this.#revision;
    const normalized = dashboardSpecFromSource(this.#source);
    this.#spec = normalized.spec;
    if (revision !== this.#revision) return;
    this.containerEl.empty();
    this.containerEl.addClass("tree-dashboard");
    if (normalized.spec === null) {
      this.#renderIssues(normalized.issues);
      return;
    }
    if (normalized.spec.kind === "third-space-week") {
      this.containerEl.createDiv({
        cls: "tree-dashboard__empty",
        text: "Loading task dashboard…",
        attr: { role: "status" },
      });
    }
    try {
      if (normalized.spec.kind === "generic") this.#renderGeneric(normalized.spec);
      else await this.#renderThirdSpace(normalized.spec, revision);
    } catch (error) {
      if (revision !== this.#revision) return;
      this.#renderIssues([String(error)]);
    }
  }

  #renderIssues(issues: readonly string[]): void {
    const error = this.containerEl.createDiv({ cls: "tree-dashboard__error" });
    error.createEl("strong", { text: "Dashboard needs attention" });
    const list = error.createEl("ul");
    for (const issue of issues) list.createEl("li", { text: issue });
  }

  #renderToolbar(
    title: string,
    subtitle: string,
    spec: DashboardSpec,
    fields: readonly string[],
  ): void {
    const toolbar = this.containerEl.createDiv({ cls: "tree-dashboard__toolbar" });
    const copy = toolbar.createDiv();
    copy.createEl("p", { cls: "tree-dashboard__eyebrow", text: subtitle });
    copy.createEl("h3", { text: title });
    const configure = toolbar.createEl("button", {
      cls: "tree-dashboard__configure",
      text: "Configure",
      attr: { "aria-label": `Configure ${title}` },
    });
    configure.addEventListener("click", () => this.#options.configure(spec, fields));
  }

  #renderGeneric(spec: Extract<DashboardSpec, { kind: "generic" }>): void {
    const notes = this.#options.repository.notes(spec.source);
    const availableFields = fieldsFromNotes(notes, this.#options.schemas());
    const groups = queryGenericDashboard(notes, spec);
    this.#renderToolbar("Task dashboard", `Folder · ${spec.source}`, spec, availableFields);
    const content = this.containerEl.createDiv({ cls: "tree-dashboard__content" });
    if (groups.every((group) => group.rows.length === 0)) {
      content.createEl("p", { cls: "tree-dashboard__empty", text: "No tasks match this dashboard." });
      return;
    }
    for (const group of groups) {
      const section = content.createEl("section", { cls: "tree-dashboard__group" });
      const heading = section.createDiv({ cls: "tree-dashboard__group-heading" });
      heading.createEl("h4", { text: group.label });
      heading.createSpan({ text: String(group.rows.length) });
      const rows = section.createDiv({ cls: "tree-dashboard__rows" });
      for (const note of group.rows) this.#renderRow(rows, note.path, note.title, spec.fields, 0);
    }
  }

  async #renderThirdSpace(
    spec: Extract<DashboardSpec, { kind: "third-space-week" }>,
    revision: number,
  ): Promise<void> {
    const graph = this.#options.repository.graph();
    const availableFields = fieldsFromPaths(
      graph.nodes.map((node) => node.path),
      this.#options.repository,
      this.#options.schemas(),
    );
    const snapshot = spec.sortMode === "configured"
      ? null
      : await this.#options.repository.executionState(spec.executionStatePath);
    this.#stateSignature = executionStateSignature(snapshot);
    if (revision !== this.#revision) return;
    this.containerEl.empty();
    this.containerEl.addClass("tree-dashboard");
    const live = snapshot !== null;
    const effective = !live && spec.sortMode !== "configured"
      ? { ...spec, sortMode: "configured" as const }
      : spec;
    const week = projectThirdSpaceWeek(graph, effective, snapshot?.states);
    this.#renderToolbar(
      "Third Space weekly operations",
      live ? `Live run · ${snapshot.generatedAt}` : "Configuration preview",
      spec,
      availableFields,
    );
    if (!live && spec.sortMode !== "configured") {
      this.containerEl.createDiv({
        cls: "tree-dashboard__notice",
        text: `Live state is unavailable at ${spec.executionStatePath}. Showing configured order.`,
        attr: { role: "status" },
      });
    }
    const content = this.containerEl.createDiv({ cls: "tree-dashboard__week" });
    for (const day of week) {
      const daySection = content.createEl("section", { cls: "tree-dashboard__day" });
      const dayHeading = daySection.createDiv({ cls: "tree-dashboard__day-heading" });
      dayHeading.createEl("p", { text: "Daily run" });
      dayHeading.createEl("h3", { text: day.label });
      dayHeading.createSpan({
        text: `${day.phases.reduce((total, phase) => total + phase.rows.length, 0)} tasks`,
      });
      for (const phase of day.phases) {
        const phaseSection = daySection.createEl("section", { cls: "tree-dashboard__phase" });
        const phaseHeading = phaseSection.createDiv({ cls: "tree-dashboard__phase-heading" });
        phaseHeading.createEl("h4", { text: phase.label });
        phaseHeading.createSpan({ text: String(phase.rows.length) });
        const rows = phaseSection.createDiv({ cls: "tree-dashboard__rows" });
        if (phase.rows.length === 0) {
          rows.createEl("p", { cls: "tree-dashboard__empty-phase", text: "No configured tasks" });
        }
        for (const row of phase.rows) this.#renderThirdSpaceRow(rows, row, spec.fields);
      }
    }
  }

  #renderThirdSpaceRow(
    rows: HTMLElement,
    row: ThirdSpaceDashboardRow,
    fields: readonly string[],
  ): void {
    const item = this.#renderRow(rows, row.task.path, row.task.title, fields, row.depth);
    const order = item.createDiv({ cls: "tree-dashboard__order" });
    if (row.inherited) {
      const override = order.createEl("button", {
        text: "Override day",
        attr: { "aria-label": `Override inherited order for ${row.task.title} in ${row.profileKey}` },
      });
      override.addEventListener("click", () => {
        void this.#runAction(override, () =>
          this.#options.repository.overrideAssignment(row.task.id, row.profileKey),
        );
      });
      return;
    }
    for (const [direction, label, glyph] of [[-1, "earlier", "↑"], [1, "later", "↓"]] as const) {
      const button = order.createEl("button", {
        text: glyph,
        attr: { "aria-label": `Move ${row.task.title} ${label} in ${row.profileKey}` },
      });
      button.addEventListener("click", () => {
        void this.#runAction(button, () =>
          this.#options.repository.moveAssignment(row.task.id, row.profileKey, direction),
        );
      });
    }
  }

  async #runAction(button: HTMLButtonElement, action: () => Promise<void>): Promise<void> {
    button.disabled = true;
    try {
      await action();
      this.#scheduleRender();
    } catch (error) {
      new Notice(String(error));
    } finally {
      button.disabled = false;
    }
  }

  #renderRow(
    rows: HTMLElement,
    path: string,
    title: string,
    fields: readonly string[],
    depth: number,
  ): HTMLElement {
    const row = rows.createDiv({ cls: "tree-dashboard__row" });
    row.style.setProperty("--tree-dashboard-depth", String(depth));
    const identity = row.createDiv({ cls: "tree-dashboard__identity" });
    const open = identity.createEl("button", {
      cls: "tree-dashboard__title",
      text: title,
      attr: { "aria-label": `Open ${title}` },
    });
    open.addEventListener("click", () => {
      void this.#options.repository.open(path).catch((error: unknown) => new Notice(String(error)));
    });
    const values = this.#options.repository.values(path);
    const properties = row.createDiv({ cls: "tree-dashboard__properties" });
    for (const key of fields) {
      this.#renderProperty(properties, path, key, values[key]);
    }
    row.createDiv({
      cls: "tree-dashboard__row-status",
      attr: { "aria-live": "polite", "aria-atomic": "true" },
    });
    return row;
  }

  #renderProperty(
    container: HTMLElement,
    path: string,
    key: string,
    value: unknown,
  ): void {
    const schema = this.#options.schemas().find((candidate) => candidate.key === key) ??
      inferPropertySchema(key, [value]);
    const field = container.createDiv({ cls: "tree-dashboard__property" });
    field.createSpan({ cls: "tree-dashboard__property-label", text: schema.label });
    if (schema.calculation !== undefined) {
      field.createEl("output", { text: displayValue(value), attr: { "aria-label": schema.label } });
      return;
    }
    if (schema.kind === "boolean") this.#renderBoolean(field, path, schema, value);
    else if (schema.kind === "enum") this.#renderEnum(field, path, schema, value);
    else if (schema.kind === "multi-enum") this.#renderMulti(field, path, schema, value);
    else this.#renderScalar(field, path, schema, value);
  }

  #renderBoolean(
    field: HTMLElement,
    path: string,
    schema: PropertySchema,
    value: unknown,
  ): void {
    const input = field.createEl("input", {
      type: "checkbox",
      attr: { "aria-label": schema.label },
    });
    input.checked = value === true;
    input.addEventListener("change", () => {
      void this.#commit(path, schema.key, input.checked, input);
    });
  }

  #renderEnum(
    field: HTMLElement,
    path: string,
    schema: PropertySchema,
    value: unknown,
  ): void {
    const current = typeof value === "string" ? value : "";
    const select = field.createEl("select", { attr: { "aria-label": schema.label } });
    if (schema.allowUnset !== false) select.createEl("option", { text: "—", value: "" });
    for (const option of schema.options ?? []) {
      select.createEl("option", { text: option.label, value: option.value });
    }
    if (current !== "" && !(schema.options ?? []).some((option) => option.value === current)) {
      select.createEl("option", { text: `${current} (unknown)`, value: current });
    }
    select.value = current;
    select.addEventListener("change", () => {
      void this.#commit(path, schema.key, select.value || undefined, select);
    });
  }

  #renderMulti(
    field: HTMLElement,
    path: string,
    schema: PropertySchema,
    value: unknown,
  ): void {
    const selected = Array.isArray(value)
      ? value.filter((entry): entry is string => typeof entry === "string")
      : [];
    const details = field.createEl("details", { cls: "tree-dashboard__multi" });
    details.createEl("summary", {
      text: selected.length === 0 ? "None" : selected.join(", "),
      attr: { "aria-label": schema.label },
    });
    const choices = details.createDiv();
    const options = [...(schema.options ?? [])];
    for (const unknown of selected) {
      if (!options.some((option) => option.value === unknown)) {
        options.push({ value: unknown, label: `${unknown} (unknown)` });
      }
    }
    for (const option of options) {
      const label = choices.createEl("label");
      const checkbox = label.createEl("input", { type: "checkbox" });
      checkbox.checked = selected.includes(option.value);
      label.createSpan({ text: option.label });
      checkbox.addEventListener("change", () => {
        const next = checkbox.checked
          ? [...selected, option.value]
          : selected.filter((entry) => entry !== option.value);
        void this.#commit(path, schema.key, next.length === 0 ? undefined : next, checkbox);
      });
    }
  }

  #renderScalar(
    field: HTMLElement,
    path: string,
    schema: PropertySchema,
    value: unknown,
  ): void {
    const type = schema.kind === "number" ? "number" : schema.kind === "date" ? "date" : "text";
    const input = field.createEl("input", { type, attr: { "aria-label": schema.label } });
    input.value = value === undefined || value === null ? "" : displayValue(value);
    input.addEventListener("change", () => {
      const next: PropertyValue | undefined = input.value === ""
        ? undefined
        : schema.kind === "number"
          ? Number(input.value)
          : input.value;
      if (typeof next === "number" && !Number.isFinite(next)) {
        input.setCustomValidity("Enter a valid number");
        input.reportValidity();
        return;
      }
      input.setCustomValidity("");
      void this.#commit(path, schema.key, next, input);
    });
  }

  async #commit(
    path: string,
    key: string,
    value: PropertyValue | undefined,
    control: HTMLInputElement | HTMLSelectElement,
  ): Promise<void> {
    control.disabled = true;
    const row = control.closest<HTMLElement>(".tree-dashboard__row");
    const status = row?.querySelector<HTMLElement>(".tree-dashboard__row-status");
    if (status !== null && status !== undefined) status.textContent = "Saving…";
    try {
      await this.#options.mutations.commit({ targetPath: path, propertyKey: key, value });
      if (status !== null && status !== undefined) status.textContent = "Saved";
      this.#scheduleRender();
    } catch (error) {
      if (status !== null && status !== undefined) status.textContent = `Could not save: ${String(error)}`;
      control.disabled = false;
    }
  }

  onunload(): void {
    if (this.#timer !== null) window.clearTimeout(this.#timer);
    if (this.#statePollTimer !== null) window.clearInterval(this.#statePollTimer);
    this.#revision += 1;
  }
}

function executionStateSignature(
  snapshot: Awaited<ReturnType<TaskDashboardRepository["executionState"]>>,
): string | null {
  return snapshot === null ? null : JSON.stringify(snapshot);
}

function fieldsFromNotes(
  notes: readonly DashboardNote[],
  schemas: readonly PropertySchema[],
): string[] {
  return [...new Set([
    ...schemas.map((schema) => schema.key),
    ...notes.flatMap((note) => Object.keys(note.values)),
  ])].sort((left, right) => left.localeCompare(right));
}

function fieldsFromPaths(
  paths: readonly string[],
  repository: TaskDashboardRepository,
  schemas: readonly PropertySchema[],
): string[] {
  return fieldsFromNotes(
    paths.map((path) => ({ path, title: path, values: repository.values(path) })),
    schemas,
  );
}

function displayValue(value: unknown): string {
  if (value === undefined || value === null || value === "") return "—";
  if (Array.isArray(value)) return value.map(displayValue).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? String(value)
    : "—";
}
