import {
  editorInfoField,
  MarkdownView,
  Menu,
  Modal,
  Notice,
  Plugin,
  TFile,
  stringifyYaml,
  type MarkdownPostProcessorContext,
} from "obsidian";
import type { EditorView } from "@codemirror/view";
import { compileCalculation, findCalculationCycle } from "./calculations.ts";
import type { PropertySchema, PropertyValue } from "./contracts.ts";
import {
  createLinkedPropertiesExtension,
  LinkedPropertiesViewRegistry,
} from "./editor-extension.ts";
import { resolveSingleRowTarget } from "./link-target.ts";
import { PropertyMutationCoordinator } from "./mutation-controller.ts";
import {
  inferPropertySchema,
  normalizeNoteFieldSelections,
  renameNoteFieldSelection,
  schemasForNote,
} from "./note-fields.ts";
import {
  layoutForNote,
  normalizeNoteLayouts,
  renameNoteLayout,
  type LinkedFieldsLayout,
} from "./note-layouts.ts";
import {
  ObsidianLinkResolver,
  ObsidianPropertyStore,
} from "./obsidian-adapter.ts";
import { parseListRow } from "./rows.ts";
import { normalizePropertySchemas, parsePropertyOptions } from "./schema.ts";
import {
  TASK_CANVAS_VIEW_TYPE,
  TaskCanvasView,
} from "./task-canvas-view.tsx";
import { TaskGraphRepository } from "./task-graph-repository.ts";
import { TaskDashboardConfigModal } from "./task-dashboard-config-modal.ts";
import { dashboardSpecData, type DashboardSpec } from "./task-dashboard-config.ts";
import { TaskDashboardRepository } from "./task-dashboard-repository.ts";
import { TaskDashboardRenderChild } from "./task-dashboard-view.ts";
import {
  DEFAULT_TASK_CANVAS_STATE,
  normalizeTaskCanvasState,
  type TaskCanvasState,
} from "./task-canvas-state.ts";

const DEFAULT_SCHEMAS: readonly PropertySchema[] = [
  {
    key: "status",
    label: "Status",
    kind: "enum",
    options: [
      { value: "todo", label: "Todo" },
      { value: "doing", label: "Doing" },
      { value: "done", label: "Done" },
    ],
    allowUnset: true,
  },
  {
    key: "priority",
    label: "Priority",
    kind: "enum",
    options: [
      { value: "P0", label: "P0 — Critical" },
      { value: "P1", label: "P1 — High" },
      { value: "P2", label: "P2 — Normal" },
      { value: "P3", label: "P3 — Low" },
    ],
    allowUnset: true,
  },
  { key: "due", label: "Due", kind: "date", allowUnset: true },
  { key: "estimate", label: "Estimate", kind: "number", allowUnset: true },
  { key: "done", label: "Done", kind: "boolean", allowUnset: true },
];

interface PluginData {
  schemas?: unknown;
  noteFields?: unknown;
  defaultFields?: unknown;
  noteLayouts?: unknown;
  taskCanvas?: unknown;
}

interface FieldChoice {
  schema: PropertySchema;
  presentCount: number;
}

interface FieldChooserOptions {
  sourcePath: string;
  choices: readonly FieldChoice[];
  selected: readonly string[];
  defaults: readonly string[];
  layout: LinkedFieldsLayout;
  save(keys: string[], layout: LinkedFieldsLayout): Promise<void>;
  configure(schema: PropertySchema, selected: readonly string[]): Promise<void>;
  createCalculation(
    selected: readonly string[],
    layout: LinkedFieldsLayout,
  ): Promise<void>;
}

interface FieldSchemaInputs {
  label: HTMLInputElement;
  kind: HTMLSelectElement;
  allowUnset: HTMLInputElement;
  options: HTMLTextAreaElement;
}

interface CalculationInputs {
  key: HTMLInputElement;
  label: HTMLInputElement;
  kind: HTMLSelectElement;
  formula: HTMLTextAreaElement;
  mode: HTMLSelectElement;
}

function normalizedDefaultFields(raw: unknown): string[] {
  return Array.isArray(raw)
    ? raw.filter((key): key is string => typeof key === "string")
    : ["status"];
}

class FieldChooserModal extends Modal {
  readonly #sourcePath: string;
  readonly #choices: readonly FieldChoice[];
  readonly #defaults: readonly string[];
  readonly #save: (keys: string[], layout: LinkedFieldsLayout) => Promise<void>;
  readonly #configure: (
    schema: PropertySchema,
    selected: readonly string[],
  ) => Promise<void>;
  readonly #createCalculation: (
    selected: readonly string[],
    layout: LinkedFieldsLayout,
  ) => Promise<void>;
  #saveQueue: Promise<void> = Promise.resolve();
  #selected: string[];
  #layout: LinkedFieldsLayout;

  constructor(
    plugin: TreeEditorLinkedPropertiesPlugin,
    options: FieldChooserOptions,
  ) {
    super(plugin.app);
    this.#sourcePath = options.sourcePath;
    this.#choices = options.choices;
    this.#selected = [...options.selected];
    this.#defaults = [...options.defaults];
    this.#layout = options.layout;
    this.#save = (keys, layout) => options.save(keys, layout);
    this.#configure = (schema, selected) =>
      options.configure(schema, selected);
    this.#createCalculation = (selected, layout) =>
      options.createCalculation(selected, layout);
  }

  onOpen(): void {
    this.modalEl.addClass("tree-editor-field-chooser");
    this.setTitle("Linked fields");
    this.contentEl.replaceChildren();

    this.#renderIntro();

    const search = this.contentEl.createEl("input", {
      type: "search",
      cls: "tree-editor-field-chooser__search",
      attr: {
        placeholder: "Find a frontmatter field…",
        "aria-label": "Find a frontmatter field",
      },
    });
    const summary = this.contentEl.createDiv({
      cls: "tree-editor-field-chooser__summary",
    });
    const list = this.contentEl.createDiv({
      cls: "tree-editor-field-chooser__list",
    });

    const render = (): void => this.#renderChoices(search, summary, list);
    search.addEventListener("input", render);
    render();

    this.#renderActions(render);
    window.setTimeout(() => search.focus(), 0);
  }

  #renderIntro(): void {
    const intro = this.contentEl.createDiv({
      cls: "tree-editor-field-chooser__intro",
    });
    intro.createEl("p", {
      text: `Choose the fields shown beside linked items throughout ${this.#sourcePath}.`,
    });
    const layout = this.contentEl.createEl("fieldset", {
      cls: "tree-editor-field-chooser__layout",
    });
    layout.createEl("legend", { text: "Field alignment" });
    this.#layoutChoice(
      layout,
      "inline",
      "After text",
      "Keep fields directly after each list item.",
    );
    this.#layoutChoice(
      layout,
      "table",
      "Aligned columns",
      "Pin fields to the row end and scroll overflowing columns together.",
    );
    intro.createEl("p", {
      cls: "tree-editor-field-chooser__hint",
      text: "Changes apply to this note only. Fields detected in its linked notes appear first.",
    });
  }

  #renderActions(render: () => void): void {
    const actions = this.contentEl.createDiv({
      cls: "tree-editor-field-chooser__actions",
    });
    const calculate = actions.createEl("button", { text: "New calculation" });
    calculate.addEventListener("click", () => {
      calculate.disabled = true;
      void this.#saveQueue
        .then(() => {
          this.close();
          return this.#createCalculation(this.#selected, this.#layout);
        })
        .catch(() => {
          calculate.disabled = false;
        });
    });
    const reset = actions.createEl("button", { text: "Use defaults" });
    reset.addEventListener("click", () => {
      this.#selected = [...this.#defaults];
      render();
      this.#persist();
    });
  }

  #layoutChoice(
    layout: HTMLElement,
    value: LinkedFieldsLayout,
    title: string,
    description: string,
  ): void {
    const choice = layout.createEl("label", {
      cls: "tree-editor-field-chooser__layout-choice",
    });
    const radio = choice.createEl("input", {
      type: "radio",
      attr: { name: "tree-editor-linked-fields-layout", value },
    });
    radio.checked = this.#layout === value;
    choice.toggleClass("is-selected", radio.checked);
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      this.#layout = value;
      for (const entry of layout.querySelectorAll<HTMLElement>(
        ".tree-editor-field-chooser__layout-choice",
      )) {
        entry.toggleClass(
          "is-selected",
          entry.querySelector<HTMLInputElement>('input[type="radio"]')?.checked ===
            true,
        );
      }
      this.#persist();
    });
    const copy = choice.createSpan();
    copy.createEl("strong", { text: title });
    copy.createEl("small", { text: description });
  }

  #renderChoices(
    search: HTMLInputElement,
    summary: HTMLElement,
    list: HTMLElement,
  ): void {
    const query = search.value.trim().toLocaleLowerCase();
    list.replaceChildren();
    summary.textContent = `${this.#selected.length} field${this.#selected.length === 1 ? "" : "s"} visible`;
    const filtered = this.#choices.filter(
      ({ schema }) =>
        query === "" ||
        schema.label.toLocaleLowerCase().includes(query) ||
        schema.key.toLocaleLowerCase().includes(query),
    );
    if (filtered.length === 0) {
      list.createDiv({
        cls: "tree-editor-field-chooser__empty",
        text: "No matching fields",
      });
      return;
    }
    for (const choice of filtered)
      this.#renderChoice(list, choice, search, summary);
  }

  #renderChoice(
    list: HTMLElement,
    choice: FieldChoice,
    search: HTMLInputElement,
    summary: HTMLElement,
  ): void {
    const { schema, presentCount } = choice;
    const row = list.createDiv({ cls: "tree-editor-field-chooser__row" });
    const checkbox = row.createEl("input", { type: "checkbox" });
    const checkboxId = `tree-editor-field-${schema.key.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
    checkbox.id = checkboxId;
    checkbox.checked = this.#selected.includes(schema.key);
    checkbox.setAttribute("aria-label", `Show ${schema.label}`);
    this.#choiceCopy(row, schema, presentCount, checkboxId);
    this.#configureChoice(row, schema);
    this.#choiceOrder(row, schema, () =>
      this.#renderChoices(search, summary, list),
    );
    checkbox.addEventListener("change", () => {
      this.#selected = checkbox.checked
        ? [...this.#selected, schema.key]
        : this.#selected.filter((key) => key !== schema.key);
      this.#renderChoices(search, summary, list);
      this.#persist();
    });
  }

  #choiceCopy(
    row: HTMLElement,
    schema: PropertySchema,
    presentCount: number,
    id: string,
  ): void {
    const copy = row.createEl("label", {
      cls: "tree-editor-field-chooser__copy",
      attr: { for: id },
    });
    copy.createSpan({
      cls: "tree-editor-field-chooser__label",
      text: schema.label,
    });
    copy.createSpan({
      cls: "tree-editor-field-chooser__meta",
      text: this.#choiceMeta(schema, presentCount),
    });
  }

  #choiceMeta(schema: PropertySchema, presentCount: number): string {
    if (schema.calculation !== undefined) {
      const storage =
        schema.calculation.mode === "virtual" ? "virtual" : "saved";
      return `${schema.key} · ${storage} calculation · ${schema.kind}`;
    }
    const presence =
      presentCount > 0
        ? ` · in ${presentCount} linked note${presentCount === 1 ? "" : "s"}`
        : "";
    return `${schema.key} · ${schema.kind}${presence}`;
  }

  #configureChoice(row: HTMLElement, schema: PropertySchema): void {
    const configure = row.createEl("button", {
      cls: "tree-editor-field-chooser__configure",
      text: "Edit",
      attr: {
        "aria-label": `Configure ${schema.label} control`,
        title:
          schema.calculation === undefined
            ? "Configure label, control type, and options"
            : "Configure formula, result type, and storage",
      },
    });
    configure.addEventListener("click", () => {
      configure.disabled = true;
      void this.#saveQueue
        .then(() => {
          this.close();
          return this.#configure(schema, this.#selected);
        })
        .catch(() => {
          configure.disabled = false;
        });
    });
  }

  #choiceOrder(
    row: HTMLElement,
    schema: PropertySchema,
    render: () => void,
  ): void {
    const index = this.#selected.indexOf(schema.key);
    const order = row.createSpan({
      cls: "tree-editor-field-chooser__order",
    });
    if (index < 0) return;
    this.#moveButton(order, "↑", schema, index, -1, render);
    order.createSpan({
      cls: "tree-editor-field-chooser__position",
      text: String(index + 1),
    });
    this.#moveButton(order, "↓", schema, index, 1, render);
  }

  #moveButton(
    container: HTMLElement,
    text: string,
    schema: PropertySchema,
    index: number,
    direction: -1 | 1,
    render: () => void,
  ): void {
    const target = index + direction;
    const button = container.createEl("button");
    button.textContent = text;
    button.setAttribute(
      "aria-label",
      `Move ${schema.label} ${direction < 0 ? "earlier" : "later"}`,
    );
    button.title = direction < 0 ? "Move earlier" : "Move later";
    button.disabled = target < 0 || target >= this.#selected.length;
    button.addEventListener("click", () => {
      const displaced = this.#selected[target];
      if (displaced === undefined) return;
      this.#selected[target] = schema.key;
      this.#selected[index] = displaced;
      render();
      this.#persist();
    });
  }

  #persist(): void {
    const selected = [...this.#selected];
    const layout = this.#layout;
    this.#saveQueue = this.#saveQueue
      .then(() => this.#save(selected, layout))
      .catch((error: unknown) => {
        new Notice(`Could not save linked fields: ${String(error)}`);
      });
  }

  onClose(): void {
    this.contentEl.replaceChildren();
  }
}

class FieldSchemaModal extends Modal {
  readonly #schema: PropertySchema;
  readonly #configured: boolean;
  readonly #save: (schema: PropertySchema) => Promise<void>;
  readonly #reset: (() => Promise<void>) | null;

  constructor(
    plugin: TreeEditorLinkedPropertiesPlugin,
    schema: PropertySchema,
    configured: boolean,
    save: (schema: PropertySchema) => Promise<void>,
    reset: (() => Promise<void>) | null,
  ) {
    super(plugin.app);
    this.#schema = schema;
    this.#configured = configured;
    this.#save = save;
    this.#reset = reset;
  }

  onOpen(): void {
    this.modalEl.addClass("tree-editor-field-schema");
    this.setTitle(`Configure ${this.#schema.key}`);
    this.contentEl.replaceChildren();
    this.contentEl.createEl("p", {
      cls: "tree-editor-field-chooser__hint",
      text: "This control definition is shared across notes. Visibility remains note-specific.",
    });

    const inputs = this.#renderForm();
    const error = this.contentEl.createDiv({
      cls: "tree-editor-field-schema__error",
    });
    error.setAttribute("role", "alert");
    this.#renderActions(inputs, error);
    window.setTimeout(() => inputs.label.focus(), 0);
  }

  #field(labelText: string): { row: HTMLElement; body: HTMLElement } {
    const row = this.contentEl.createDiv({
      cls: "tree-editor-field-schema__row",
    });
    row.createEl("label", {
      cls: "tree-editor-field-schema__label",
      text: labelText,
    });
    return {
      row,
      body: row.createDiv({ cls: "tree-editor-field-schema__body" }),
    };
  }

  #renderForm(): FieldSchemaInputs {
    const label = this.#field("Display label").body.createEl("input", {
      type: "text",
      attr: { "aria-label": "Field display label" },
    });
    label.value = this.#schema.label;
    const kind = this.#field("Control type").body.createEl("select", {
      attr: { "aria-label": "Field control type" },
    });
    for (const [value, text] of [
      ["text", "Text"],
      ["number", "Number"],
      ["boolean", "Boolean"],
      ["date", "Date"],
      ["enum", "Dropdown"],
      ["multi-enum", "Multi-select"],
    ] as const)
      kind.createEl("option", { value, text });
    kind.value = this.#schema.kind;
    const unsetLabel = this.#field("Empty values").body.createEl("label", {
      cls: "tree-editor-field-schema__check",
    });
    const allowUnset = unsetLabel.createEl("input", { type: "checkbox" });
    allowUnset.checked = this.#schema.allowUnset !== false;
    unsetLabel.append(document.createTextNode("Allow clearing this field"));
    const optionField = this.#field("Dropdown options");
    const options = this.#optionsInput(optionField.body);
    const sync = (): void =>
      optionField.row.toggleClass(
        "is-hidden",
        kind.value !== "enum" && kind.value !== "multi-enum",
      );
    kind.addEventListener("change", sync);
    sync();
    return { label, kind, allowUnset, options };
  }

  #optionsInput(body: HTMLElement): HTMLTextAreaElement {
    const options = body.createEl("textarea", {
      attr: {
        rows: "7",
        "aria-label": "Dropdown options",
        placeholder: "backlog | To do\ndoing | In progress\ndone | Done",
      },
    });
    options.value = (this.#schema.options ?? [])
      .map(
        (option) =>
          `${option.value}${option.label === option.value ? "" : ` | ${option.label}`}`,
      )
      .join("\n");
    body.createDiv({
      cls: "tree-editor-field-chooser__hint",
      text: "One value per line. Add “| Label” when the visible label should differ.",
    });
    return options;
  }

  #renderActions(inputs: FieldSchemaInputs, error: HTMLElement): void {
    const actions = this.contentEl.createDiv({
      cls: "tree-editor-field-chooser__actions",
    });
    if (this.#configured && this.#reset !== null)
      this.#resetButton(actions, error);
    const cancel = actions.createEl("button", { text: "Cancel" });
    cancel.addEventListener("click", () => this.close());
    const save = actions.createEl("button", {
      cls: "mod-cta",
      text: "Save control",
    });
    save.addEventListener("click", () => this.#saveInputs(inputs, save, error));
  }

  #resetButton(actions: HTMLElement, error: HTMLElement): void {
    const reset = actions.createEl("button", {
      text: "Reset to detected type",
    });
    reset.addEventListener("click", () => {
      reset.disabled = true;
      void this.#reset?.()
        .then(() => this.close())
        .catch((failure: unknown) => {
          error.textContent = String(failure);
          reset.disabled = false;
        });
    });
  }

  #saveInputs(
    inputs: FieldSchemaInputs,
    save: HTMLButtonElement,
    error: HTMLElement,
  ): void {
    const normalizedOptions = parsePropertyOptions(inputs.options.value);
    if (
      (inputs.kind.value === "enum" || inputs.kind.value === "multi-enum") &&
      normalizedOptions.length === 0
    ) {
      error.textContent = "Add at least one dropdown option.";
      inputs.options.focus();
      return;
    }
    const schema: PropertySchema = {
      key: this.#schema.key,
      label: inputs.label.value.trim() || this.#schema.key,
      kind: inputs.kind.value as PropertySchema["kind"],
      allowUnset: inputs.allowUnset.checked,
    };
    if (schema.kind === "enum" || schema.kind === "multi-enum")
      schema.options = normalizedOptions;
    save.disabled = true;
    void this.#save(schema)
      .then(() => this.close())
      .catch((failure: unknown) => {
        error.textContent = String(failure);
        save.disabled = false;
      });
  }

  onClose(): void {
    this.contentEl.replaceChildren();
  }
}

class CalculationFieldModal extends Modal {
  readonly #schema: PropertySchema | null;
  readonly #save: (schema: PropertySchema) => Promise<void>;
  readonly #delete: (() => Promise<void>) | null;

  constructor(
    plugin: TreeEditorLinkedPropertiesPlugin,
    schema: PropertySchema | null,
    save: (schema: PropertySchema) => Promise<void>,
    deleteCalculation: (() => Promise<void>) | null,
  ) {
    super(plugin.app);
    this.#schema = schema;
    this.#save = save;
    this.#delete = deleteCalculation;
  }

  onOpen(): void {
    this.modalEl.addClass("tree-editor-field-schema");
    this.setTitle(
      this.#schema === null
        ? "New calculated field"
        : `Configure ${this.#schema.key}`,
    );
    this.contentEl.replaceChildren();
    this.contentEl.createEl("p", {
      cls: "tree-editor-field-chooser__hint",
      text: "Formulas read the linked note's frontmatter. They cannot run JavaScript or modify other fields.",
    });

    const inputs = this.#renderForm();
    const error = this.contentEl.createDiv({
      cls: "tree-editor-field-schema__error",
    });
    error.setAttribute("role", "alert");
    this.#renderActions(inputs, error);
    window.setTimeout(
      () => (this.#schema === null ? inputs.key : inputs.formula).focus(),
      0,
    );
  }

  #field(labelText: string): HTMLElement {
    const row = this.contentEl.createDiv({
      cls: "tree-editor-field-schema__row",
    });
    row.createEl("label", {
      cls: "tree-editor-field-schema__label",
      text: labelText,
    });
    return row.createDiv({ cls: "tree-editor-field-schema__body" });
  }

  #renderForm(): CalculationInputs {
    return {
      key: this.#keyInput(),
      label: this.#labelInput(),
      kind: this.#kindInput(),
      formula: this.#formulaInput(),
      mode: this.#modeInput(),
    };
  }

  #keyInput(): HTMLInputElement {
    const body = this.#field("Field key");
    const key = body.createEl("input", {
      type: "text",
      attr: {
        "aria-label": "Calculated field key",
        placeholder: "total_cost",
      },
    });
    key.value = this.#schema?.key ?? "";
    key.disabled = this.#schema !== null;
    body.createDiv({
      cls: "tree-editor-field-chooser__hint",
      text: "For a saved calculation, this is also the frontmatter output key.",
    });
    return key;
  }

  #labelInput(): HTMLInputElement {
    const label = this.#field("Display label").createEl("input", {
      type: "text",
      attr: {
        "aria-label": "Calculated field display label",
        placeholder: "Total cost",
      },
    });
    label.value = this.#schema?.label ?? "";
    return label;
  }

  #kindInput(): HTMLSelectElement {
    const kind = this.#field("Result type").createEl("select", {
      attr: { "aria-label": "Calculated field result type" },
    });
    for (const [value, text] of [
      ["number", "Number"],
      ["text", "Text"],
      ["boolean", "Boolean"],
      ["date", "Date"],
    ] as const) {
      kind.createEl("option", { value, text });
    }
    kind.value = this.#schema?.kind ?? "number";
    return kind;
  }

  #formulaInput(): HTMLTextAreaElement {
    const body = this.#field("Formula");
    const formula = body.createEl("textarea", {
      attr: {
        rows: "5",
        "aria-label": "Calculated field formula",
        placeholder: "round(hours * hourly_rate, 2)",
      },
    });
    formula.value = this.#schema?.calculation?.formula ?? "";
    body.createDiv({
      cls: "tree-editor-field-chooser__hint",
      text: "Use field names directly, or {field name} for keys with spaces. Operators: + − × ÷ %, comparisons, &&, ||, !. Functions: if, coalesce, round, min, max, sum, average, abs, ceil, floor, length, concat, lower, upper.",
    });
    return formula;
  }

  #modeInput(): HTMLSelectElement {
    const body = this.#field("Storage");
    const mode = body.createEl("select", {
      attr: { "aria-label": "Calculated field storage mode" },
    });
    mode.createEl("option", {
      value: "virtual",
      text: "Virtual — display only",
    });
    mode.createEl("option", {
      value: "materialized",
      text: "Saved — keep output in frontmatter",
    });
    mode.value = this.#schema?.calculation?.mode ?? "virtual";
    body.createDiv({
      cls: "tree-editor-field-chooser__hint",
      text: "Virtual values never touch the note. Saved values automatically synchronize this field key.",
    });
    return mode;
  }

  #renderActions(inputs: CalculationInputs, error: HTMLElement): void {
    const actions = this.contentEl.createDiv({
      cls: "tree-editor-field-chooser__actions",
    });
    if (this.#delete !== null) this.#deleteButton(actions, error);
    const cancel = actions.createEl("button", { text: "Cancel" });
    cancel.addEventListener("click", () => this.close());
    const save = actions.createEl("button", {
      cls: "mod-cta",
      text: "Save calculation",
    });
    save.addEventListener("click", () => this.#saveInputs(inputs, save, error));
  }

  #deleteButton(actions: HTMLElement, error: HTMLElement): void {
    const remove = actions.createEl("button", { text: "Delete calculation" });
    remove.addEventListener("click", () => {
      remove.disabled = true;
      void this.#delete?.()
        .then(() => this.close())
        .catch((failure: unknown) => {
          error.textContent = String(failure);
          remove.disabled = false;
        });
    });
  }

  #saveInputs(
    inputs: CalculationInputs,
    save: HTMLButtonElement,
    error: HTMLElement,
  ): void {
    const key = inputs.key.value.trim();
    if (!this.#validate(inputs, key, error)) return;
    const schema: PropertySchema = {
      key,
      label: inputs.label.value.trim() || key,
      kind: inputs.kind.value as PropertySchema["kind"],
      allowUnset: true,
      calculation: {
        formula: inputs.formula.value.trim(),
        mode: inputs.mode.value as "virtual" | "materialized",
      },
    };
    save.disabled = true;
    void this.#save(schema)
      .then(() => this.close())
      .catch((failure: unknown) => {
        error.textContent = String(failure);
        save.disabled = false;
      });
  }

  #validate(
    inputs: CalculationInputs,
    key: string,
    error: HTMLElement,
  ): boolean {
    if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/u.test(key) || key === "position") {
      error.textContent =
        "Use a field key beginning with a letter or underscore; then use letters, numbers, dots, dashes, or underscores.";
      inputs.key.focus();
      return false;
    }
    try {
      const compiled = compileCalculation(inputs.formula.value);
      if (!compiled.dependencies.includes(key)) return true;
      error.textContent = "A calculation cannot read its own output key.";
    } catch (failure) {
      error.textContent = String(failure);
    }
    inputs.formula.focus();
    return false;
  }

  onClose(): void {
    this.contentEl.replaceChildren();
  }
}

export default class TreeEditorLinkedPropertiesPlugin extends Plugin {
  readonly #registry = new LinkedPropertiesViewRegistry();
  #store!: ObsidianPropertyStore;
  #resolver!: ObsidianLinkResolver;
  #mutations!: PropertyMutationCoordinator;
  #configuredSchemas: PropertySchema[] = [];
  #noteFields: Record<string, string[]> = {};
  #noteLayouts: Record<string, LinkedFieldsLayout> = {};
  #defaultFields: string[] = ["status"];
  readonly #materializations = new Map<string, string>();
  #taskGraphRepository!: TaskGraphRepository;
  #taskDashboardRepository!: TaskDashboardRepository;
  #taskCanvasState: TaskCanvasState = DEFAULT_TASK_CANVAS_STATE;
  readonly #taskCanvasViews = new Set<TaskCanvasView>();

  async onload(): Promise<void> {
    const data = (await this.loadData()) as PluginData | null;
    this.#loadPluginData(data);
    this.#initializeServices();
    this.#registerTaskCanvas();
    this.#registerTaskDashboard();
    this.#registerEditor();
    this.#registerCommands();
    this.#registerEvents();
  }

  #loadPluginData(data: PluginData | null): void {
    const normalized = normalizePropertySchemas(
      data?.schemas ?? DEFAULT_SCHEMAS,
    );
    const safeSchemas = this.#withoutCalculationCycles(normalized.schemas);
    this.#configuredSchemas =
      safeSchemas.length > 0 ? safeSchemas : [...DEFAULT_SCHEMAS];
    this.#noteFields = normalizeNoteFieldSelections(data?.noteFields);
    this.#noteLayouts = normalizeNoteLayouts(data?.noteLayouts);
    this.#defaultFields = normalizedDefaultFields(data?.defaultFields);
    this.#taskCanvasState = normalizeTaskCanvasState(data?.taskCanvas);
    if (normalized.issues.length > 0) {
      console.warn(
        "Tree Editor Linked Properties ignored invalid schema entries",
        normalized.issues,
      );
    }
  }

  #withoutCalculationCycles(
    schemas: readonly PropertySchema[],
  ): PropertySchema[] {
    let safeSchemas = [...schemas];
    while (true) {
      const cycle = findCalculationCycle(
        safeSchemas.flatMap((schema) =>
          schema.calculation === undefined
            ? []
            : [{ key: schema.key, formula: schema.calculation.formula }],
        ),
      );
      if (cycle === null) break;
      const cyclicKeys = new Set(cycle);
      console.warn(
        "Tree Editor Linked Properties ignored cyclic calculations",
        cycle,
      );
      safeSchemas = safeSchemas.filter((schema) => !cyclicKeys.has(schema.key));
    }
    return safeSchemas;
  }

  #initializeServices(): void {
    this.#store = new ObsidianPropertyStore(this.app);
    this.#resolver = new ObsidianLinkResolver(this.app);
    this.#taskGraphRepository = new TaskGraphRepository(this.app);
    this.#mutations = new PropertyMutationCoordinator({
      reader: this.#store,
      writer: this.#store,
      onStateChanged: (targetPath) =>
        this.#registry.refreshTarget(targetPath, "mutation"),
    });
    this.#taskDashboardRepository = new TaskDashboardRepository(this.app, {
      schemas: () => this.#configuredSchemas,
      materialize: (path, schema, value) =>
        this.#materializeCalculation(path, schema, value),
    });
  }

  #registerEditor(): void {
    this.registerEditorExtension(
      createLinkedPropertiesExtension({
        resolver: this.#resolver,
        reader: this.#store,
        mutations: this.#mutations,
        registry: this.#registry,
        sourcePath(view: EditorView): string | null {
          return view.state.field(editorInfoField, false)?.file?.path ?? null;
        },
        schemasForSource: (sourcePath, targetPaths) =>
          schemasForNote(
            sourcePath,
            this.#schemasForTargets(targetPaths),
            this.#noteFields,
            this.#defaultFields,
          ),
        valuesForTarget: (targetPath) => this.#store.entries(targetPath),
        materialize: (targetPath, schema, value) =>
          this.#materializeCalculation(targetPath, schema, value),
        layoutForSource: (sourcePath) =>
          layoutForNote(sourcePath, this.#noteLayouts),
        chooseFields: (sourcePath) => this.openFieldChooser(sourcePath),
        reportError: (message) => new Notice(message),
      }),
    );
  }

  #registerCommands(): void {
    this.#registerTaskCanvasCommand();
    this.#registerTaskDashboardCommand();
    this.#registerChooserCommand();
    this.#registerLayoutCommand();
    this.#registerUndoCommand();
  }

  #registerTaskDashboard(): void {
    this.registerMarkdownCodeBlockProcessor(
      "tree-dashboard",
      (source, element, context) => {
        const child = new TaskDashboardRenderChild(element, source, {
          app: this.app,
          repository: this.#taskDashboardRepository,
          mutations: this.#mutations,
          schemas: () => this.#configuredSchemas,
          configure: (spec, fields) => {
            new TaskDashboardConfigModal(this.app, spec, fields, async (next) =>
              this.#saveDashboardSpec(context, element, next),
            ).open();
          },
        });
        context.addChild(child);
      },
    );
  }

  #registerTaskDashboardCommand(): void {
    this.addCommand({
      id: "insert-task-dashboard",
      name: "Insert task dashboard",
      editorCallback: (editor) => {
        editor.replaceSelection(
          "```tree-dashboard\npreset: third-space-week\nfields:\n  - category\n  - priority\n  - hands_on_minutes\nsort: configured\nshowEmpty: false\n```",
        );
      },
    });
  }

  async #saveDashboardSpec(
    context: MarkdownPostProcessorContext,
    element: HTMLElement,
    spec: DashboardSpec,
  ): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(context.sourcePath);
    if (!(file instanceof TFile)) throw new Error("Dashboard note is no longer available.");
    const section = context.getSectionInfo(element);
    if (section === null) throw new Error("Obsidian could not locate this dashboard block.");
    const replacement = `\`\`\`tree-dashboard\n${stringifyYaml(dashboardSpecData(spec)).trimEnd()}\n\`\`\``;
    await this.app.vault.process(file, (content) => {
      const lines = content.split("\n");
      lines.splice(
        section.lineStart,
        section.lineEnd - section.lineStart + 1,
        ...replacement.split("\n"),
      );
      return lines.join("\n");
    });
  }

  #registerTaskCanvas(): void {
    this.registerView(
      TASK_CANVAS_VIEW_TYPE,
      (leaf) => {
        const view = new TaskCanvasView(leaf, {
          repository: this.#taskGraphRepository,
          getState: () => this.#taskCanvasState,
          saveState: async (state) => {
            this.#taskCanvasState = state;
            await this.#savePluginData();
          },
          onDispose: (closed) => this.#taskCanvasViews.delete(closed),
        });
        this.#taskCanvasViews.add(view);
        return view;
      },
    );
    this.addRibbonIcon("git-fork", "Open Task Canvas", () => {
      void this.#activateTaskCanvas();
    });
  }

  #registerTaskCanvasCommand(): void {
    this.addCommand({
      id: "open-task-canvas",
      name: "Open Task Canvas",
      callback: () => void this.#activateTaskCanvas(),
    });
  }

  async #activateTaskCanvas(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(TASK_CANVAS_VIEW_TYPE)[0];
    const leaf = existing ?? this.app.workspace.getLeaf("tab");
    if (existing === undefined) {
      await leaf.setViewState({ type: TASK_CANVAS_VIEW_TYPE, active: true });
    }
    await this.app.workspace.revealLeaf(leaf);
  }

  #registerChooserCommand(): void {
    this.addCommand({
      id: "choose-linked-fields-for-note",
      name: "Choose linked fields for this note",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!(file instanceof TFile) || file.extension !== "md") {
          return false;
        }
        if (!checking) {
          this.openFieldChooser(file.path);
        }
        return true;
      },
    });
  }

  #registerLayoutCommand(): void {
    this.addCommand({
      id: "toggle-linked-fields-layout-for-note",
      name: "Toggle linked fields alignment for this note",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!(file instanceof TFile) || file.extension !== "md") {
          return false;
        }
        if (!checking) {
          void this.#toggleLayout(file.path);
        }
        return true;
      },
    });
  }

  #registerUndoCommand(): void {
    this.addCommand({
      id: "undo-last-linked-property-change",
      name: "Undo last linked property change",
      checkCallback: (checking) => {
        if (!this.#mutations.canUndo()) {
          return false;
        }
        if (!checking) {
          void this.#mutations
            .undoLast()
            .then((undone) => {
              if (undone) {
                new Notice("Reverted the last linked property change");
              }
            })
            .catch(
              (error: unknown) =>
                new Notice(`Could not revert: ${String(error)}`),
            );
        }
        return true;
      },
    });
  }

  #registerEvents(): void {
    this.#registerEditorMenu();
    this.#registerMetadataEvents();
    this.#registerResolutionEvents();
    this.#registerVaultEvents();
  }

  #registerEditorMenu(): void {
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu: Menu, _editor, view) => {
        if (view instanceof MarkdownView && view.file !== null) {
          menu.addItem((item) =>
            item
              .setTitle("Choose linked fields for this note")
              .setIcon("list-filter")
              .onClick(() => this.openFieldChooser(view.file?.path ?? "")),
          );
          menu.addItem((item) =>
            item
              .setTitle("Toggle linked fields alignment")
              .setIcon("columns-3")
              .onClick(() => void this.#toggleLayout(view.file?.path ?? "")),
          );
        }
      }),
    );
  }

  #registerMetadataEvents(): void {
    this.registerEvent(
      this.app.metadataCache.on("changed", (file) => {
        this.#mutations.clearTargetStatuses(file.path);
        this.#registry.refreshTarget(file.path, "changed");
        this.#refreshTaskCanvases();
      }),
    );
    this.registerEvent(
      this.app.metadataCache.on("deleted", (file) => {
        this.#registry.refreshTarget(file.path, "deleted");
        this.#refreshTaskCanvases();
      }),
    );
  }

  #registerVaultEvents(): void {
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) =>
        this.#handleRename(file, oldPath),
      ),
    );
    this.registerEvent(
      this.app.vault.on("delete", (file) => this.#handleDelete(file)),
    );
  }

  #registerResolutionEvents(): void {
    this.registerEvent(
      this.app.metadataCache.on("resolve", (file) =>
        this.#registry.refreshSource(file.path, "resolve"),
      ),
    );
    this.registerEvent(
      this.app.metadataCache.on("resolved", () => {
        this.#registry.refreshAll("resolved");
        this.#refreshTaskCanvases();
      }),
    );
  }

  #handleRename(file: unknown, oldPath: string): void {
    if (!(file instanceof TFile)) return;
    this.#registry.refreshRenamed(oldPath, file.path);
    const fieldsRenamed = renameNoteFieldSelection(
      this.#noteFields,
      oldPath,
      file.path,
    );
    const layoutRenamed = renameNoteLayout(
      this.#noteLayouts,
      oldPath,
      file.path,
    );
    if (fieldsRenamed || layoutRenamed) void this.#savePluginData();
    this.#refreshTaskCanvases();
  }

  #handleDelete(file: unknown): void {
    if (!(file instanceof TFile)) return;
    this.#registry.refreshTarget(file.path, "vault-delete");
    delete this.#noteFields[file.path];
    delete this.#noteLayouts[file.path];
    void this.#savePluginData();
    this.#refreshTaskCanvases();
  }

  #refreshTaskCanvases(): void {
    for (const view of this.#taskCanvasViews) view.refresh();
  }

  openFieldChooser(sourcePath: string): void {
    if (sourcePath === "") {
      return;
    }
    const targets = this.#linkedTargets(sourcePath);
    const schemas = this.#schemasForTargets(targets);
    const present = new Map<string, number>();
    for (const targetPath of targets) {
      for (const key of Object.keys(this.#store.entries(targetPath))) {
        present.set(key, (present.get(key) ?? 0) + 1);
      }
    }
    const selected = this.#noteFields[sourcePath] ?? this.#defaultFields;
    const choices = this.#fieldChoices(schemas, present, selected);
    new FieldChooserModal(this, {
      sourcePath,
      choices,
      selected,
      defaults: this.#defaultFields,
      layout: layoutForNote(sourcePath, this.#noteLayouts),
      save: async (keys, layout) =>
        this.#saveNoteFields(sourcePath, keys, layout),
      configure: async (schema) => this.#openFieldSchema(sourcePath, schema),
      createCalculation: async () => this.#openCalculation(sourcePath, null),
    }).open();
  }

  #fieldChoices(
    schemas: readonly PropertySchema[],
    present: ReadonlyMap<string, number>,
    selected: readonly string[],
  ): FieldChoice[] {
    return schemas
      .filter(
        (schema) =>
          present.has(schema.key) ||
          selected.includes(schema.key) ||
          this.#configuredSchemas.some((entry) => entry.key === schema.key),
      )
      .map((schema) => ({ schema, presentCount: present.get(schema.key) ?? 0 }))
      .sort(
        (left, right) =>
          Number(right.presentCount > 0) - Number(left.presentCount > 0) ||
          left.schema.label.localeCompare(right.schema.label),
      );
  }

  async #saveNoteFields(
    sourcePath: string,
    keys: string[],
    layout: LinkedFieldsLayout,
  ): Promise<void> {
    this.#noteFields[sourcePath] = keys;
    this.#noteLayouts[sourcePath] = layout;
    await this.#savePluginData();
    this.#registry.refreshSource(sourcePath, "field-selection");
  }

  async #toggleLayout(sourcePath: string): Promise<void> {
    if (sourcePath === "") {
      return;
    }
    const next =
      layoutForNote(sourcePath, this.#noteLayouts) === "inline"
        ? "table"
        : "inline";
    this.#noteLayouts[sourcePath] = next;
    await this.#savePluginData();
    this.#registry.refreshSource(sourcePath, "layout-toggle");
    new Notice(
      next === "table"
        ? "Linked fields aligned in columns"
        : "Linked fields placed after text",
    );
  }

  async #openFieldSchema(
    sourcePath: string,
    schema: PropertySchema,
  ): Promise<void> {
    if (schema.calculation !== undefined) {
      this.#openCalculation(sourcePath, schema);
      return;
    }
    const configured = this.#configuredSchemas.some(
      (entry) => entry.key === schema.key,
    );
    new FieldSchemaModal(
      this,
      schema,
      configured,
      async (updated) => this.#saveFieldSchema(sourcePath, updated),
      configured
        ? async () => this.#resetFieldSchema(sourcePath, schema.key)
        : null,
    ).open();
  }

  async #saveFieldSchema(
    sourcePath: string,
    updated: PropertySchema,
  ): Promise<void> {
    const index = this.#configuredSchemas.findIndex(
      (entry) => entry.key === updated.key,
    );
    if (index < 0) this.#configuredSchemas.push(updated);
    else this.#configuredSchemas[index] = updated;
    await this.#savePluginData();
    this.#registry.refreshAll("schema-configured");
    window.setTimeout(() => this.openFieldChooser(sourcePath), 0);
  }

  async #resetFieldSchema(sourcePath: string, key: string): Promise<void> {
    this.#configuredSchemas = this.#configuredSchemas.filter(
      (entry) => entry.key !== key,
    );
    await this.#savePluginData();
    this.#registry.refreshAll("schema-reset");
    window.setTimeout(() => this.openFieldChooser(sourcePath), 0);
  }

  #openCalculation(sourcePath: string, existing: PropertySchema | null): void {
    new CalculationFieldModal(
      this,
      existing,
      async (schema) => this.#saveCalculation(sourcePath, schema),
      existing === null
        ? null
        : async () => this.#deleteCalculation(sourcePath, existing),
    ).open();
  }

  async #saveCalculation(
    sourcePath: string,
    schema: PropertySchema,
  ): Promise<void> {
    const index = this.#configuredSchemas.findIndex(
      (entry) => entry.key === schema.key,
    );
    const sourceSchemas = this.#schemasForTargets(this.#linkedTargets(sourcePath));
    if (index < 0 && sourceSchemas.some((entry) => entry.key === schema.key)) {
      throw new Error(`A field named ${schema.key} already exists`);
    }
    const nextSchemas = [...this.#configuredSchemas];
    if (index < 0) nextSchemas.push(schema);
    else nextSchemas[index] = schema;
    this.#assertNoCalculationCycle(nextSchemas);
    this.#configuredSchemas = nextSchemas;
    const selected = this.#noteFields[sourcePath] ?? [...this.#defaultFields];
    if (!selected.includes(schema.key)) {
      this.#noteFields[sourcePath] = [...selected, schema.key];
    }
    await this.#savePluginData();
    this.#registry.refreshAll("calculation-configured");
    window.setTimeout(() => this.openFieldChooser(sourcePath), 0);
  }

  #assertNoCalculationCycle(schemas: readonly PropertySchema[]): void {
    const calculations = schemas.flatMap((schema) =>
      schema.calculation === undefined
        ? []
        : [{ key: schema.key, formula: schema.calculation.formula }],
    );
    const cycle = findCalculationCycle(calculations);
    if (cycle !== null) {
      throw new Error(
        `Calculated fields form a dependency cycle: ${cycle.join(" → ")}`,
      );
    }
  }

  async #deleteCalculation(
    sourcePath: string,
    existing: PropertySchema,
  ): Promise<void> {
    this.#configuredSchemas = this.#configuredSchemas.filter(
      (entry) => entry.key !== existing.key,
    );
    if (existing.calculation?.mode === "virtual") {
      for (const [path, keys] of Object.entries(this.#noteFields)) {
        this.#noteFields[path] = keys.filter((key) => key !== existing.key);
      }
    }
    await this.#savePluginData();
    this.#registry.refreshAll("calculation-deleted");
    window.setTimeout(() => this.openFieldChooser(sourcePath), 0);
  }

  #linkedTargets(sourcePath: string): Set<string> {
    const targets = new Set<string>();
    const active = this.app.workspace.getActiveViewOfType(MarkdownView);
    const text =
      active?.file?.path === sourcePath ? active.editor.getValue() : null;
    if (typeof text !== "string") {
      return targets;
    }
    let offset = 0;
    for (const line of text.split("\n")) {
      const row = parseListRow(line, offset);
      if (row !== null) {
        const resolved = resolveSingleRowTarget(
          row,
          sourcePath,
          this.#resolver,
        );
        if (resolved !== null) {
          targets.add(resolved.target.path);
        }
      }
      offset += line.length + 1;
    }
    return targets;
  }

  #schemasForTargets(targetPaths: ReadonlySet<string>): PropertySchema[] {
    const valuesByKey = new Map<string, unknown[]>();
    for (const targetPath of targetPaths) {
      for (const [key, value] of Object.entries(this.#store.entries(targetPath))) {
        const values = valuesByKey.get(key) ?? [];
        values.push(value);
        valuesByKey.set(key, values);
      }
    }
    const catalog = new Map<string, PropertySchema>();
    for (const [key, values] of valuesByKey) {
      catalog.set(key, inferPropertySchema(key, values));
    }
    for (const schema of this.#configuredSchemas) {
      catalog.set(schema.key, schema);
    }
    return [...catalog.values()];
  }

  #materializeCalculation(
    targetPath: string,
    schema: PropertySchema,
    value: PropertyValue | undefined,
  ): void {
    if (schema.calculation?.mode !== "materialized") {
      return;
    }
    const mutationKey = `${targetPath}\u0000${schema.key}`;
    const desired = JSON.stringify([value]);
    const current = JSON.stringify([this.#store.read(targetPath, schema.key)]);
    if (current === desired) {
      this.#materializations.delete(mutationKey);
      return;
    }
    if (this.#materializations.get(mutationKey) === desired) {
      return;
    }
    this.#materializations.set(mutationKey, desired);
    window.setTimeout(() => {
      if (this.#materializations.get(mutationKey) !== desired) {
        return;
      }
      void this.#mutations
        .commit({ targetPath, propertyKey: schema.key, value }, false)
        .catch((error: unknown) => {
          if (this.#materializations.get(mutationKey) === desired) {
            this.#materializations.delete(mutationKey);
          }
          new Notice(
            `Could not update calculated field ${schema.label}: ${String(error)}`,
          );
        });
    }, 0);
  }

  async #savePluginData(): Promise<void> {
    await this.saveData({
      schemas: this.#configuredSchemas,
      noteFields: this.#noteFields,
      noteLayouts: this.#noteLayouts,
      defaultFields: this.#defaultFields,
      taskCanvas: this.#taskCanvasState,
    } satisfies PluginData);
  }
}
