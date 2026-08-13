import {
  StateEffect,
  type Extension,
  type Range,
  type Text,
} from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import type {
  LinkedPropertyReader,
  LinkResolver,
  ParsedPropertyValue,
  PropertyMutationStatus,
  PropertyOption,
  PropertySchema,
  PropertyValue,
  ResolvedLinkedTarget,
} from "./contracts.ts";
import {
  evaluateCalculation,
  type CalculationValue,
} from "./calculations.ts";
import { controlValue } from "./control-value.ts";
import { resolveSingleRowTarget } from "./link-target.ts";
import type { PropertyMutationCoordinator } from "./mutation-controller.ts";
import type { LinkedFieldsLayout } from "./note-layouts.ts";
import { parseListRow } from "./rows.ts";
import { formatPropertyValue, parsePropertyValue } from "./schema.ts";

declare global {
  interface Window {
    createEl<K extends keyof HTMLElementTagNameMap>(
      tag: K,
    ): HTMLElementTagNameMap[K];
  }
}

const refreshLinkedProperties = StateEffect.define<string>();

interface ViewDependencies {
  sourcePath: string | null;
  targets: ReadonlySet<string>;
}

export class LinkedPropertiesViewRegistry {
  readonly #views = new Map<EditorView, ViewDependencies>();
  readonly #horizontalOffsets = new Map<string, number>();
  #openMultiPicker: { key: string; values: string[] } | null = null;

  update(
    view: EditorView,
    sourcePath: string | null,
    targets: ReadonlySet<string>,
  ): void {
    this.#views.set(view, { sourcePath, targets: new Set(targets) });
  }

  remove(view: EditorView): void {
    this.#views.delete(view);
  }

  refreshAll(reason = "all"): void {
    this.#refreshMatching(() => true, reason);
  }

  refreshSource(sourcePath: string, reason = "source"): void {
    this.#refreshMatching((entry) => entry.sourcePath === sourcePath, reason);
  }

  refreshTarget(targetPath: string, reason = "target"): void {
    this.#refreshMatching((entry) => entry.targets.has(targetPath), reason);
  }

  refreshRenamed(oldPath: string, newPath: string): void {
    this.#refreshMatching(
      (entry) =>
        entry.sourcePath === oldPath ||
        entry.sourcePath === newPath ||
        entry.targets.has(oldPath) ||
        entry.targets.has(newPath),
      "rename",
    );
  }

  horizontalOffset(sourcePath: string): number {
    return this.#horizontalOffsets.get(sourcePath) ?? 0;
  }

  multiPickerValues(key: string): readonly string[] | null {
    return this.#openMultiPicker?.key === key
      ? this.#openMultiPicker.values
      : null;
  }

  keepMultiPickerOpen(key: string, values: readonly string[]): void {
    this.#openMultiPicker = { key, values: [...values] };
  }

  closeMultiPicker(key: string): void {
    if (this.#openMultiPicker?.key === key) {
      this.#openMultiPicker = null;
    }
  }

  syncHorizontalScroll(
    sourcePath: string,
    scrollLeft: number,
    origin: HTMLElement,
  ): void {
    this.#horizontalOffsets.set(sourcePath, scrollLeft);
    for (const [view, entry] of this.#views) {
      if (entry.sourcePath !== sourcePath) {
        continue;
      }
      for (const rail of view.dom.querySelectorAll<HTMLElement>(
        ".tree-editor-linked-properties--table",
      )) {
        if (
          rail !== origin &&
          rail.dataset.sourcePath === sourcePath &&
          rail.scrollLeft !== scrollLeft
        ) {
          rail.scrollLeft = scrollLeft;
        }
      }
    }
  }

  #refreshMatching(
    predicate: (entry: ViewDependencies) => boolean,
    reason: string,
  ): void {
    for (const [view, entry] of this.#views) {
      if (predicate(entry)) {
        view.dispatch({ effects: refreshLinkedProperties.of(reason) });
      }
    }
  }
}

export interface LinkedPropertiesExtensionOptions {
  resolver: LinkResolver;
  reader: LinkedPropertyReader;
  mutations: PropertyMutationCoordinator;
  registry: LinkedPropertiesViewRegistry;
  sourcePath(view: EditorView): string | null;
  schemasForSource(
    sourcePath: string,
    targetPaths: ReadonlySet<string>,
  ): readonly PropertySchema[];
  valuesForTarget(targetPath: string): Readonly<Record<string, unknown>>;
  materialize?(
    targetPath: string,
    schema: PropertySchema,
    value: PropertyValue | undefined,
  ): void;
  layoutForSource(sourcePath: string): LinkedFieldsLayout;
  chooseFields(sourcePath: string): void;
  reportError(message: string): void;
}

interface FieldData {
  schema: PropertySchema;
  parsed: ParsedPropertyValue;
  displayValue: string;
  status: PropertyMutationStatus;
  calculated: boolean;
  calculationError: string | undefined;
}

interface WidgetData {
  widgetId: string;
  sourcePath: string;
  target: ResolvedLinkedTarget;
  fields: readonly FieldData[];
  layout: LinkedFieldsLayout;
}

interface MultiPickerContext {
  field: FieldData;
  multi: HTMLElement;
  summary: HTMLButtonElement;
  pickerKey: string;
  values: Set<string>;
}

function fieldState(
  field: FieldData,
): "valid" | "unset" | "invalid" | "unknown" {
  return field.parsed.status === "valid" && !field.parsed.knownOption
    ? "unknown"
    : field.parsed.status;
}

function rawControlValue(field: FieldData): PropertyValue | undefined {
  return field.parsed.status === "valid" ? field.parsed.value : undefined;
}

function stopEditorEvent(event: Event): void {
  event.stopPropagation();
}

function detachedElement<K extends keyof HTMLElementTagNameMap>(
  document: Document,
  tag: K,
): HTMLElementTagNameMap[K] {
  return document.win.createEl(tag);
}

interface FocusSelection {
  start: number | null;
  end: number | null;
}

function canRestoreFocus(
  document: Document,
  control: HTMLElement,
  ariaLabel: string,
): boolean {
  const current = document.activeElement;
  return (
    current === null ||
    current === control ||
    current === document.body ||
    current === document.documentElement ||
    current.getAttribute("aria-label") === ariaLabel
  );
}

function restoreSelection(
  target: HTMLElement | null | undefined,
  selection: FocusSelection | null,
): void {
  if (selection === null || !(target instanceof HTMLInputElement)) return;
  if (target.type === "number" || target.type === "date") return;
  target.setSelectionRange(selection.start, selection.end);
}

function restoreWidgetFocus(
  control: HTMLElement,
  widgetId: string,
  ariaLabel: string,
  selection: FocusSelection | null,
): void {
  const document = control.ownerDocument;
  if (!canRestoreFocus(document, control, ariaLabel)) return;
  const widget = [
    ...document.querySelectorAll<HTMLElement>(".tree-editor-linked-properties"),
  ].find((candidate) => candidate.dataset.widgetId === widgetId);
  const replacement = [
    ...(widget?.querySelectorAll<HTMLElement>(
      ".tree-editor-linked-properties__control",
    ) ?? []),
  ].find((candidate) => candidate.getAttribute("aria-label") === ariaLabel);
  const focusTarget = replacement?.matches(
    ".tree-editor-linked-properties__multi",
  )
    ? replacement.querySelector<HTMLElement>(
        ".tree-editor-linked-properties__multi-trigger",
      )
    : replacement;
  focusTarget?.focus();
  restoreSelection(focusTarget, selection);
}

class LinkedPropertyWidget extends WidgetType {
  readonly #data: WidgetData;
  readonly #options: LinkedPropertiesExtensionOptions;

  constructor(data: WidgetData, options: LinkedPropertiesExtensionOptions) {
    super();
    this.#data = data;
    this.#options = options;
  }

  eq(other: LinkedPropertyWidget): boolean {
    return JSON.stringify(this.#data) === JSON.stringify(other.#data);
  }

  toDOM(view: EditorView): HTMLElement {
    const document = view.dom.ownerDocument;
    const container = this.#createContainer(document);
    const rail = detachedElement(document, "span");
    rail.className = "tree-editor-linked-properties__rail";
    if (this.#data.layout === "table") this.#configureTable(container, rail);
    container.append(rail);
    rail.append(this.#createTarget(document));
    for (const field of this.#data.fields) {
      rail.append(this.#createField(document, field));
    }
    rail.append(this.#createChooser(document));
    return container;
  }

  #createContainer(document: Document): HTMLElement {
    const container = detachedElement(document, "span");
    container.className = `tree-editor-linked-properties tree-editor-linked-properties--${this.#data.layout}`;
    container.contentEditable = "false";
    container.setAttribute("role", "group");
    container.dataset.widgetId = this.#data.widgetId;
    container.dataset.sourcePath = this.#data.sourcePath;
    const scrolling =
      this.#data.layout === "table" ? "; horizontally scrollable columns" : "";
    container.setAttribute(
      "aria-label",
      `${this.#data.target.name} linked-note properties${scrolling}`,
    );
    container.addEventListener("mousedown", stopEditorEvent);
    container.addEventListener("pointerdown", stopEditorEvent);
    return container;
  }

  #configureTable(container: HTMLElement, rail: HTMLElement): void {
    container.tabIndex = 0;
    container.title =
      "Linked fields in aligned columns. Scroll horizontally to see more.";
    rail.style.gridTemplateColumns = [
      "minmax(8rem, 1fr)",
      ...this.#data.fields.map(() => "11rem"),
      "4.5rem",
    ].join(" ");
    window.requestAnimationFrame(() => {
      if (container.isConnected) {
        container.scrollLeft = this.#options.registry.horizontalOffset(
          this.#data.sourcePath,
        );
      }
    });
    container.addEventListener("scroll", () =>
      this.#synchronizeScroll(container),
    );
    container.addEventListener(
      "wheel",
      (event) => this.#shiftWheel(container, event),
      {
        passive: false,
      },
    );
  }

  #synchronizeScroll(container: HTMLElement): void {
    if (!container.isConnected) return;
    this.#options.registry.syncHorizontalScroll(
      this.#data.sourcePath,
      container.scrollLeft,
      container,
    );
  }

  #shiftWheel(container: HTMLElement, event: WheelEvent): void {
    if (!event.shiftKey || event.deltaY === 0) return;
    event.preventDefault();
    container.scrollLeft += event.deltaY;
  }

  #createTarget(document: Document): HTMLElement {
    const target = detachedElement(document, "span");
    target.className = "tree-editor-linked-properties__target";
    target.textContent = this.#data.target.name;
    target.title = this.#data.target.path;
    return target;
  }

  #createChooser(document: Document): HTMLElement {
    const choose = detachedElement(document, "button");
    choose.type = "button";
    choose.className = "tree-editor-linked-properties__choose";
    choose.textContent = "Fields";
    choose.title = `Choose properties shown for every linked item in ${this.#data.sourcePath}`;
    choose.setAttribute(
      "aria-label",
      `Choose visible linked-note fields for ${this.#data.sourcePath}`,
    );
    choose.addEventListener("click", (event) => {
      stopEditorEvent(event);
      this.#options.chooseFields(this.#data.sourcePath);
    });
    return choose;
  }

  ignoreEvent(): boolean {
    return true;
  }

  #createField(document: Document, field: FieldData): HTMLElement {
    const wrapper = detachedElement(document, "span");
    const state = fieldState(field);
    wrapper.className = `tree-editor-linked-properties__field tree-editor-linked-properties__field--${state}${field.calculated ? " tree-editor-linked-properties__field--calculated" : ""}`;
    wrapper.setAttribute("role", "group");
    wrapper.setAttribute("aria-label", `${field.schema.label} field`);
    wrapper.title =
      field.calculationError ??
      `${this.#data.target.path} — ${field.schema.label}: ${field.displayValue}`;

    const label = detachedElement(document, "span");
    label.className = "tree-editor-linked-properties__label";
    label.textContent = field.schema.label;
    wrapper.append(label);

    const control = this.#createControl(document, field);
    control.classList.add("tree-editor-linked-properties__control");
    control.setAttribute(
      "aria-label",
      `${field.schema.label} for ${this.#data.target.name}`,
    );
    for (const eventName of [
      "keydown",
      "keyup",
      "keypress",
      "input",
      "change",
      "click",
    ] as const) {
      control.addEventListener(eventName, stopEditorEvent);
    }
    wrapper.append(control);
    wrapper.append(this.#createStatus(document, field, state));
    return wrapper;
  }

  #createStatus(
    document: Document,
    field: FieldData,
    state: ReturnType<typeof fieldState>,
  ): HTMLElement {
    const status = detachedElement(document, "span");
    status.className = `tree-editor-linked-properties__status tree-editor-linked-properties__status--${field.status.state}`;
    status.setAttribute("aria-live", "polite");
    if (field.status.state === "saving") {
      status.textContent = "…";
      status.title = "Saving";
    } else if (field.status.state === "saved") {
      status.textContent = "✓";
      status.title = "Saved";
    } else if (field.status.state === "error") {
      status.textContent = "!";
      status.title = field.status.message;
    } else if (state === "invalid" || state === "unknown") {
      status.textContent = "!";
      status.title =
        state === "invalid"
          ? (field.calculationError ?? "Invalid stored value")
          : "Unknown configured option";
    }
    return status;
  }

  #createControl(document: Document, field: FieldData): HTMLElement {
    const current = rawControlValue(field);
    if (field.calculated) return this.#createCalculated(document, field);
    if (field.schema.kind === "boolean")
      return this.#createBoolean(document, field, current);
    if (field.schema.kind === "multi-enum")
      return this.#createMulti(document, field, current);
    if (field.schema.kind === "enum")
      return this.#createEnum(document, field, current);
    return this.#createScalar(document, field, current);
  }

  #createCalculated(document: Document, field: FieldData): HTMLElement {
    const output = detachedElement(document, "output");
    output.className = "tree-editor-linked-properties__calculation";
    output.textContent = field.displayValue;
    output.setAttribute("aria-readonly", "true");
    return output;
  }

  #createBoolean(
    document: Document,
    field: FieldData,
    current: PropertyValue | undefined,
  ): HTMLElement {
    if (field.schema.allowUnset === false) {
      const checkbox = detachedElement(document, "input");
      checkbox.type = "checkbox";
      checkbox.checked = current === true;
      checkbox.addEventListener("change", () => {
        void this.#commit(field.schema, checkbox.checked, checkbox);
      });
      return checkbox;
    }
    const select = detachedElement(document, "select");
    for (const [value, label] of [
      ["", "Unset"],
      ["true", "Yes"],
      ["false", "No"],
    ] as const) {
      this.#appendOption(select, value, label, false);
    }
    select.value = current === undefined ? "" : String(current);
    select.addEventListener("change", () => {
      void this.#commit(
        field.schema,
        select.value === "" ? "" : select.value === "true",
        select,
      );
    });
    return select;
  }

  #createMulti(
    document: Document,
    field: FieldData,
    current: PropertyValue | undefined,
  ): HTMLElement {
    const multi = detachedElement(document, "span");
    multi.className = "tree-editor-linked-properties__multi";
    const pickerKey = JSON.stringify([this.#data.widgetId, field.schema.key]);
    const persisted = Array.isArray(current) ? current : [];
    const values = new Set(
      this.#options.registry.multiPickerValues(pickerKey) ?? persisted,
    );
    const summary = this.#multiSummary(document, field, values);
    const context = { field, multi, summary, pickerKey, values };
    const panel = this.#multiPanel(document, context);
    multi.append(summary, panel);
    this.#restoreMultiPanel(multi, panel, pickerKey, () =>
      this.#openPanel(summary, panel),
    );
    return multi;
  }

  #multiSummary(
    document: Document,
    field: FieldData,
    values: ReadonlySet<string>,
  ): HTMLButtonElement {
    const summary = detachedElement(document, "button");
    summary.type = "button";
    summary.className = "tree-editor-linked-properties__multi-trigger";
    this.#updateMultiSummary(summary, field, values);
    summary.setAttribute("aria-haspopup", "dialog");
    summary.setAttribute("aria-expanded", "false");
    return summary;
  }

  #multiPanel(document: Document, context: MultiPickerContext): HTMLElement {
    const panel = detachedElement(document, "span");
    panel.className = "tree-editor-linked-properties__multi-panel";
    panel.setAttribute("popover", "auto");
    panel.setAttribute("role", "dialog");
    panel.setAttribute(
      "aria-label",
      `${context.field.schema.label} options for ${this.#data.target.name}`,
    );
    for (const option of this.#multiOptions(context.field, context.values)) {
      panel.append(this.#multiOption(document, context, option));
    }
    panel.addEventListener("toggle", () =>
      this.#multiToggle(
        context.multi,
        context.summary,
        panel,
        context.pickerKey,
      ),
    );
    context.summary.addEventListener("click", () =>
      this.#multiClick(
        context.summary,
        panel,
        context.pickerKey,
        context.values,
      ),
    );
    return panel;
  }

  #multiOptions(
    field: FieldData,
    values: ReadonlySet<string>,
  ): PropertyOption[] {
    const options = [...(field.schema.options ?? [])];
    for (const value of values) {
      if (!options.some((option) => option.value === value)) {
        options.push({ value, label: `${value} (unknown)` });
      }
    }
    return options;
  }

  #multiOption(
    document: Document,
    context: MultiPickerContext,
    option: PropertyOption,
  ): HTMLElement {
    const label = detachedElement(document, "label");
    const checkbox = detachedElement(document, "input");
    checkbox.type = "checkbox";
    checkbox.checked = context.values.has(option.value);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) context.values.add(option.value);
      else context.values.delete(option.value);
      this.#updateMultiSummary(context.summary, context.field, context.values);
      const selected = [...context.values];
      this.#options.registry.keepMultiPickerOpen(context.pickerKey, selected);
      void this.#commit(context.field.schema, selected, context.multi).catch(
        () => this.#multiFailure(context.pickerKey),
      );
    });
    label.append(checkbox, document.createTextNode(option.label));
    return label;
  }

  #updateMultiSummary(
    summary: HTMLButtonElement,
    field: FieldData,
    values: ReadonlySet<string>,
  ): void {
    summary.textContent = values.size === 0 ? "Unset" : [...values].join(", ");
    summary.setAttribute(
      "aria-label",
      `${field.schema.label} for ${this.#data.target.name}: ${summary.textContent}`,
    );
  }

  #multiFailure(pickerKey: string): void {
    this.#options.registry.closeMultiPicker(pickerKey);
    this.#options.registry.refreshTarget(
      this.#data.target.path,
      "multi-select-error",
    );
  }

  #multiToggle(
    multi: HTMLElement,
    summary: HTMLButtonElement,
    panel: HTMLElement,
    pickerKey: string,
  ): void {
    const open = panel.matches(":popover-open");
    summary.setAttribute("aria-expanded", String(open));
    if (!open && multi.isConnected)
      this.#options.registry.closeMultiPicker(pickerKey);
  }

  #multiClick(
    summary: HTMLButtonElement,
    panel: HTMLElement,
    pickerKey: string,
    values: ReadonlySet<string>,
  ): void {
    if (panel.matches(":popover-open")) {
      this.#options.registry.closeMultiPicker(pickerKey);
      panel.hidePopover();
      return;
    }
    this.#options.registry.keepMultiPickerOpen(pickerKey, [...values]);
    this.#openPanel(summary, panel);
  }

  #openPanel(summary: HTMLElement, panel: HTMLElement): void {
    if (typeof panel.showPopover !== "function") return;
    const rect = summary.getBoundingClientRect();
    panel.style.insetInlineStart = `${Math.min(rect.left, window.innerWidth - 220)}px`;
    panel.style.insetBlockStart = `${Math.min(rect.bottom + 4, window.innerHeight - 240)}px`;
    panel.showPopover();
  }

  #restoreMultiPanel(
    multi: HTMLElement,
    panel: HTMLElement,
    pickerKey: string,
    openPanel: () => void,
  ): void {
    if (this.#options.registry.multiPickerValues(pickerKey) === null) return;
    window.requestAnimationFrame(() => {
      if (multi.isConnected && !panel.matches(":popover-open")) openPanel();
    });
  }

  #createEnum(
    document: Document,
    field: FieldData,
    current: PropertyValue | undefined,
  ): HTMLElement {
    const select = detachedElement(document, "select");
    const currentValue = typeof current === "string" ? current : undefined;
    if (field.schema.allowUnset !== false)
      this.#appendOption(select, "", "Unset", false);
    for (const option of field.schema.options ?? []) {
      this.#appendOption(
        select,
        option.value,
        option.label,
        option.value === currentValue,
      );
    }
    if (
      currentValue !== undefined &&
      !(field.schema.options ?? []).some(
        (option) => option.value === currentValue,
      )
    ) {
      const unknown = this.#appendOption(
        select,
        currentValue,
        `${currentValue} (unknown)`,
        true,
      );
      unknown.dataset.unknown = "true";
    }
    select.addEventListener("change", () => {
      void this.#commit(field.schema, select.value, select);
    });
    return select;
  }

  #appendOption(
    select: HTMLSelectElement,
    value: string,
    label: string,
    selected: boolean,
  ): HTMLOptionElement {
    const option = detachedElement(select.ownerDocument, "option");
    option.value = value;
    option.textContent = label;
    option.selected = selected;
    select.append(option);
    return option;
  }

  #createScalar(
    document: Document,
    field: FieldData,
    current: PropertyValue | undefined,
  ): HTMLElement {
    const input = detachedElement(document, "input");
    input.type =
      field.schema.kind === "date"
        ? "date"
        : field.schema.kind === "number"
          ? "number"
          : "text";
    input.value = current === undefined ? "" : String(current);
    input.placeholder = field.displayValue;
    const committed = { value: input.value };
    const commit = (): void => this.#commitScalar(input, field, committed);
    input.addEventListener("change", commit);
    input.addEventListener("blur", commit);
    input.addEventListener("keydown", (event) =>
      this.#scalarKey(event, input, current, commit),
    );
    return input;
  }

  #commitScalar(
    input: HTMLInputElement,
    field: FieldData,
    committed: { value: string },
  ): void {
    if (input.value === committed.value) return;
    const parsed = controlValue(field.schema, input.value);
    if (!parsed.ok) {
      input.setCustomValidity(parsed.message);
      input.reportValidity();
      return;
    }
    input.setCustomValidity("");
    committed.value = input.value;
    void this.#write(field.schema, parsed.value, input);
  }

  #scalarKey(
    event: KeyboardEvent,
    input: HTMLInputElement,
    current: PropertyValue | undefined,
    commit: () => void,
  ): void {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    } else if (event.key === "Escape") {
      input.value = current === undefined ? "" : String(current);
      input.setCustomValidity("");
      input.blur();
    }
  }

  #commit(
    schema: PropertySchema,
    raw: string | boolean | readonly string[],
    control: HTMLElement,
  ): Promise<void> {
    const parsed = controlValue(schema, raw);
    if (!parsed.ok) {
      this.#options.reportError(parsed.message);
      return Promise.resolve();
    }
    return this.#write(schema, parsed.value, control);
  }

  #write(
    schema: PropertySchema,
    value: PropertyValue | undefined,
    control: HTMLElement,
  ): Promise<void> {
    const restoreFocus = this.#focusRestorer(control);
    const operation = this.#options.mutations.commit({
      targetPath: this.#data.target.path,
      propertyKey: schema.key,
      value,
    });
    void operation
      .catch((error: unknown) => this.#options.reportError(String(error)))
      .finally(() => {
        for (const delay of [0, 75, 250]) {
          window.setTimeout(restoreFocus, delay);
        }
      });
    return operation;
  }

  #focusRestorer(control: HTMLElement): () => void {
    const activeElement = control.ownerDocument.activeElement;
    if (activeElement !== control && !control.contains(activeElement)) {
      return () => undefined;
    }
    const ariaLabel = control.getAttribute("aria-label");
    if (ariaLabel === null) return () => undefined;
    const input =
      control.tagName === "INPUT" ? (control as HTMLInputElement) : null;
    const selection =
      input === null
        ? null
        : { start: input.selectionStart, end: input.selectionEnd };
    return () =>
      restoreWidgetFocus(control, this.#data.widgetId, ariaLabel, selection);
  }
}

function calculatedValue(
  target: ResolvedLinkedTarget,
  schema: PropertySchema,
  options: LinkedPropertiesExtensionOptions,
): { parsed: ParsedPropertyValue; error: string | undefined } {
  const calculation = schema.calculation;
  if (calculation === undefined) return storedValue(target, schema, options);
  const result = evaluateCalculation(
    calculation.formula,
    options.valuesForTarget(target.path),
  );
  if (!result.ok) return invalidCalculation(calculation.formula, result.error);
  const raw = calculationResultValue(schema, result.value);
  const parsed = parsePropertyValue(schema, raw);
  materializeValue(target, schema, parsed, options);
  return { parsed, error: undefined };
}

function calculationResultValue(
  schema: PropertySchema,
  value: CalculationValue,
): unknown {
  if (schema.kind === "text" && value != null) {
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean") {
      return String(value);
    }
    return value.map((entry) =>
      typeof entry === "string" ||
      typeof entry === "number" ||
      typeof entry === "boolean"
        ? String(entry)
        : JSON.stringify(entry) ?? "",
    ).join(",");
  }
  return value ?? undefined;
}

function materializeValue(
  target: ResolvedLinkedTarget,
  schema: PropertySchema,
  parsed: ParsedPropertyValue,
  options: LinkedPropertiesExtensionOptions,
): void {
  if (
    schema.calculation?.mode !== "materialized" ||
    parsed.status === "invalid"
  ) {
    return;
  }
  const value = parsed.status === "valid" ? parsed.value : undefined;
  options.materialize?.(target.path, schema, value);
}

function storedValue(
  target: ResolvedLinkedTarget,
  schema: PropertySchema,
  options: LinkedPropertiesExtensionOptions,
): { parsed: ParsedPropertyValue; error: undefined } {
  return {
    parsed: parsePropertyValue(
      schema,
      options.reader.read(target.path, schema.key),
    ),
    error: undefined,
  };
}

function invalidCalculation(
  formula: string,
  error: string,
): { parsed: ParsedPropertyValue; error: string } {
  return {
    parsed: { status: "invalid", raw: formula, reason: error },
    error,
  };
}

function fieldData(
  target: ResolvedLinkedTarget,
  schema: PropertySchema,
  options: LinkedPropertiesExtensionOptions,
): FieldData {
  const { parsed, error } = calculatedValue(target, schema, options);
  return {
    schema,
    parsed,
    displayValue: formatPropertyValue(parsed),
    status: options.mutations.status(target.path, schema.key),
    calculated: schema.calculation !== undefined,
    calculationError: error,
  };
}

function widgetData(
  sourcePath: string,
  target: ResolvedLinkedTarget,
  lineFrom: number,
  schemas: readonly PropertySchema[],
  options: LinkedPropertiesExtensionOptions,
): WidgetData {
  return {
    widgetId: JSON.stringify([sourcePath, lineFrom, target.path]),
    sourcePath,
    target,
    fields: schemas.map((schema) => fieldData(target, schema, options)),
    layout: options.layoutForSource(sourcePath),
  };
}

interface ExclusionState {
  frontmatter: boolean;
  fence: { marker: string; length: number } | null;
}

function fenceAtStart(text: string): { marker: string; length: number } | null {
  const trimmed = text.trimStart();
  const marker = trimmed[0];
  if (marker !== "`" && marker !== "~") return null;
  let length = 0;
  while (trimmed[length] === marker) length += 1;
  return length >= 3 ? { marker, length } : null;
}

function closesFence(
  text: string,
  fence: { marker: string; length: number },
): boolean {
  const trimmed = text.trim();
  return (
    trimmed.length >= fence.length &&
    [...trimmed].every((character) => character === fence.marker)
  );
}

function lineIsExcluded(
  text: string,
  lineNumber: number,
  state: ExclusionState,
): boolean {
  if (state.frontmatter) {
    if (lineNumber > 1 && text.trim() === "---") state.frontmatter = false;
    return true;
  }
  if (state.fence !== null) {
    if (closesFence(text, state.fence)) state.fence = null;
    return true;
  }
  state.fence = fenceAtStart(text);
  return state.fence !== null;
}

function excludedLines(document: Text): Set<number> {
  const excluded = new Set<number>();
  const state: ExclusionState = {
    fence: null,
    frontmatter: document.lines > 0 && document.line(1).text.trim() === "---",
  };
  for (let lineNumber = 1; lineNumber <= document.lines; lineNumber += 1) {
    if (lineIsExcluded(document.line(lineNumber).text, lineNumber, state)) {
      excluded.add(lineNumber);
    }
  }
  return excluded;
}

function decorationsForLine(
  line: ReturnType<Text["lineAt"]>,
  sourcePath: string,
  schemas: readonly PropertySchema[],
  options: LinkedPropertiesExtensionOptions,
): { ranges: Range<Decoration>[]; targetPath: string } | null {
  const row = parseListRow(line.text, line.from);
  if (row === null) return null;
  const resolved = resolveSingleRowTarget(row, sourcePath, options.resolver);
  if (resolved === null) return null;
  const ranges: Range<Decoration>[] = [];
  if (options.layoutForSource(sourcePath) === "table") {
    ranges.push(
      Decoration.line({
        attributes: { class: "tree-editor-linked-properties-row--table" },
      }).range(line.from),
    );
  }
  ranges.push(
    Decoration.widget({
      widget: new LinkedPropertyWidget(
        widgetData(
          sourcePath,
          resolved.target,
          resolved.association.lineFrom,
          schemas,
          options,
        ),
        options,
      ),
      side: 1,
    }).range(line.to),
  );
  return { ranges, targetPath: resolved.target.path };
}

function buildDecorations(
  view: EditorView,
  options: LinkedPropertiesExtensionOptions,
): {
  decorations: DecorationSet;
  sourcePath: string | null;
  targets: Set<string>;
} {
  const sourcePath = options.sourcePath(view);
  const targets = new Set<string>();
  if (sourcePath === null) {
    return { decorations: Decoration.none, sourcePath, targets };
  }

  const excluded = excludedLines(view.state.doc);
  const schemaTargets = linkedTargetsForDocument(
    view.state.doc,
    sourcePath,
    options,
    excluded,
  );
  const schemas = options.schemasForSource(sourcePath, schemaTargets);
  const ranges: Range<Decoration>[] = [];
  const visitedLines = new Set<number>();
  for (const visible of view.visibleRanges) {
    appendVisibleDecorations(
      view,
      visible,
      { sourcePath, schemas, options, excluded, visitedLines },
      ranges,
      targets,
    );
  }

  return { decorations: Decoration.set(ranges, true), sourcePath, targets };
}

function linkedTargetsForDocument(
  document: Text,
  sourcePath: string,
  options: LinkedPropertiesExtensionOptions,
  excluded: ReadonlySet<number>,
): Set<string> {
  const targets = new Set<string>();
  for (let lineNumber = 1; lineNumber <= document.lines; lineNumber += 1) {
    if (excluded.has(lineNumber)) continue;
    const line = document.line(lineNumber);
    const row = parseListRow(line.text, line.from);
    if (row === null) continue;
    const resolved = resolveSingleRowTarget(row, sourcePath, options.resolver);
    if (resolved !== null) targets.add(resolved.target.path);
  }
  return targets;
}

interface DecorationContext {
  sourcePath: string;
  schemas: readonly PropertySchema[];
  options: LinkedPropertiesExtensionOptions;
  excluded: ReadonlySet<number>;
  visitedLines: Set<number>;
}

function appendVisibleDecorations(
  view: EditorView,
  visible: { from: number; to: number },
  context: DecorationContext,
  ranges: Range<Decoration>[],
  targets: Set<string>,
): void {
  let position = visible.from;
  while (position <= visible.to) {
    const line = view.state.doc.lineAt(position);
    if (
      !context.visitedLines.has(line.from) &&
      !context.excluded.has(line.number)
    ) {
      context.visitedLines.add(line.from);
      const decorated = decorationsForLine(
        line,
        context.sourcePath,
        context.schemas,
        context.options,
      );
      if (decorated !== null) {
        targets.add(decorated.targetPath);
        ranges.push(...decorated.ranges);
      }
    }
    if (line.to >= visible.to || line.to === view.state.doc.length) break;
    position = line.to + 1;
  }
}

export function createLinkedPropertiesExtension(
  options: LinkedPropertiesExtensionOptions,
): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      readonly #view: EditorView;

      constructor(view: EditorView) {
        this.#view = view;
        const built = buildDecorations(view, options);
        this.decorations = built.decorations;
        options.registry.update(view, built.sourcePath, built.targets);
      }

      update(update: ViewUpdate): void {
        const refreshRequested = update.transactions.some((transaction) =>
          transaction.effects.some((effect) =>
            effect.is(refreshLinkedProperties),
          ),
        );
        if (
          !update.docChanged &&
          !update.viewportChanged &&
          !refreshRequested
        ) {
          return;
        }
        const built = buildDecorations(update.view, options);
        this.decorations = built.decorations;
        options.registry.update(update.view, built.sourcePath, built.targets);
      }

      destroy(): void {
        options.registry.remove(this.#view);
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
}
