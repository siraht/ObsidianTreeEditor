import { StateEffect, type Extension, type Range, type Text } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate
} from "@codemirror/view";
import type {
  LinkedPropertyReader,
  LinkResolver,
  ParsedPropertyValue,
  PropertyMutationStatus,
  PropertySchema,
  PropertyValue,
  ResolvedLinkedTarget
} from "./contracts.ts";
import { evaluateCalculation } from "./calculations.ts";
import { controlValue } from "./control-value.ts";
import { resolveSingleRowTarget } from "./link-target.ts";
import type { PropertyMutationCoordinator } from "./mutation-controller.ts";
import type { LinkedFieldsLayout } from "./note-layouts.ts";
import { parseListRow } from "./rows.ts";
import { formatPropertyValue, parsePropertyValue } from "./schema.ts";

const refreshLinkedProperties = StateEffect.define<string>();

interface ViewDependencies {
  sourcePath: string | null;
  targets: ReadonlySet<string>;
}

export class LinkedPropertiesViewRegistry {
  readonly #views = new Map<EditorView, ViewDependencies>();
  readonly #horizontalOffsets = new Map<string, number>();
  #openMultiPicker: { key: string; values: string[] } | null = null;

  update(view: EditorView, sourcePath: string | null, targets: ReadonlySet<string>): void {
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
      "rename"
    );
  }

  horizontalOffset(sourcePath: string): number {
    return this.#horizontalOffsets.get(sourcePath) ?? 0;
  }

  multiPickerValues(key: string): readonly string[] | null {
    return this.#openMultiPicker?.key === key ? this.#openMultiPicker.values : null;
  }

  keepMultiPickerOpen(key: string, values: readonly string[]): void {
    this.#openMultiPicker = { key, values: [...values] };
  }

  closeMultiPicker(key: string): void {
    if (this.#openMultiPicker?.key === key) {
      this.#openMultiPicker = null;
    }
  }

  syncHorizontalScroll(sourcePath: string, scrollLeft: number, origin: HTMLElement): void {
    this.#horizontalOffsets.set(sourcePath, scrollLeft);
    for (const [view, entry] of this.#views) {
      if (entry.sourcePath !== sourcePath) {
        continue;
      }
      for (const rail of view.dom.querySelectorAll<HTMLElement>(
        ".tree-editor-linked-properties--table"
      )) {
        if (rail !== origin && rail.dataset.sourcePath === sourcePath && rail.scrollLeft !== scrollLeft) {
          rail.scrollLeft = scrollLeft;
        }
      }
    }
  }

  #refreshMatching(predicate: (entry: ViewDependencies) => boolean, reason: string): void {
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
  schemasForSource(sourcePath: string): readonly PropertySchema[];
  valuesForTarget(targetPath: string): Readonly<Record<string, unknown>>;
  materialize?(targetPath: string, schema: PropertySchema, value: PropertyValue | undefined): void;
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

function fieldState(field: FieldData): "valid" | "unset" | "invalid" | "unknown" {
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
    const container = document.createElement("span");
    container.className = `tree-editor-linked-properties tree-editor-linked-properties--${this.#data.layout}`;
    container.contentEditable = "false";
    container.setAttribute("role", "group");
    container.dataset.widgetId = this.#data.widgetId;
    container.dataset.sourcePath = this.#data.sourcePath;
    container.setAttribute(
      "aria-label",
      `${this.#data.target.name} linked-note properties${this.#data.layout === "table" ? "; horizontally scrollable columns" : ""}`
    );
    container.addEventListener("mousedown", stopEditorEvent);
    container.addEventListener("pointerdown", stopEditorEvent);

    const rail = document.createElement("span");
    rail.className = "tree-editor-linked-properties__rail";
    if (this.#data.layout === "table") {
      container.tabIndex = 0;
      container.title = "Linked fields in aligned columns. Scroll horizontally to see more.";
      rail.style.gridTemplateColumns = [
        "minmax(8rem, 1fr)",
        ...this.#data.fields.map(() => "11rem"),
        "4.5rem"
      ].join(" ");
      window.requestAnimationFrame(() => {
        if (container.isConnected) {
          container.scrollLeft = this.#options.registry.horizontalOffset(this.#data.sourcePath);
        }
      });
      container.addEventListener("scroll", () => {
        if (!container.isConnected) {
          return;
        }
        this.#options.registry.syncHorizontalScroll(
          this.#data.sourcePath,
          container.scrollLeft,
          container
        );
      });
      container.addEventListener("wheel", (event) => {
        if (event.shiftKey && event.deltaY !== 0) {
          event.preventDefault();
          container.scrollLeft += event.deltaY;
        }
      }, { passive: false });
    }
    container.append(rail);

    const target = document.createElement("span");
    target.className = "tree-editor-linked-properties__target";
    target.textContent = this.#data.target.name;
    target.title = this.#data.target.path;
    rail.append(target);

    for (const field of this.#data.fields) {
      rail.append(this.#createField(document, field));
    }

    const choose = document.createElement("button");
    choose.type = "button";
    choose.className = "tree-editor-linked-properties__choose";
    choose.textContent = "Fields";
    choose.title = `Choose properties shown for every linked item in ${this.#data.sourcePath}`;
    choose.setAttribute("aria-label", `Choose visible linked-note fields for ${this.#data.sourcePath}`);
    choose.addEventListener("click", (event) => {
      stopEditorEvent(event);
      this.#options.chooseFields(this.#data.sourcePath);
    });
    rail.append(choose);
    return container;
  }

  ignoreEvent(): boolean {
    return true;
  }

  #createField(document: Document, field: FieldData): HTMLElement {
    const wrapper = document.createElement("span");
    const state = fieldState(field);
    wrapper.className = `tree-editor-linked-properties__field tree-editor-linked-properties__field--${state}`;
    wrapper.setAttribute("role", "group");
    wrapper.setAttribute("aria-label", `${field.schema.label} field`);
    wrapper.title = field.calculationError ??
      `${this.#data.target.path} — ${field.schema.label}: ${field.displayValue}`;

    const label = document.createElement("span");
    label.className = "tree-editor-linked-properties__label";
    label.textContent = field.schema.label;
    wrapper.append(label);

    const control = this.#createControl(document, field);
    control.classList.add("tree-editor-linked-properties__control");
    control.setAttribute("aria-label", `${field.schema.label} for ${this.#data.target.name}`);
    for (const eventName of ["keydown", "keyup", "keypress", "input", "change", "click"]) {
      control.addEventListener(eventName, stopEditorEvent);
    }
    wrapper.append(control);

    const status = document.createElement("span");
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
      status.title = state === "invalid"
        ? field.calculationError ?? "Invalid stored value"
        : "Unknown configured option";
    }
    wrapper.append(status);
    return wrapper;
  }

  #createControl(document: Document, field: FieldData): HTMLElement {
    const current = rawControlValue(field);
    if (field.calculated) {
      const output = document.createElement("output");
      output.className = "tree-editor-linked-properties__calculation";
      output.textContent = field.displayValue;
      output.setAttribute("aria-readonly", "true");
      return output;
    }
    if (field.schema.kind === "boolean") {
      if (field.schema.allowUnset !== false) {
        const select = document.createElement("select");
        const booleanOptions: readonly (readonly [string, string])[] = [
          ["", "Unset"],
          ["true", "Yes"],
          ["false", "No"]
        ];
        for (const [value, label] of booleanOptions) {
          const option = document.createElement("option");
          option.value = value;
          option.textContent = label;
          select.append(option);
        }
        select.value = current === undefined ? "" : current === true ? "true" : "false";
        select.addEventListener("change", () => {
          if (select.value === "") {
            this.#commit(field.schema, "", select);
          } else {
            this.#commit(field.schema, select.value === "true", select);
          }
        });
        return select;
      }
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = current === true;
      checkbox.addEventListener("change", () =>
        this.#commit(field.schema, checkbox.checked, checkbox)
      );
      return checkbox;
    }

    if (field.schema.kind === "multi-enum") {
      const multi = document.createElement("span");
      multi.className = "tree-editor-linked-properties__multi";
      const summary = document.createElement("button");
      summary.type = "button";
      summary.className = "tree-editor-linked-properties__multi-trigger";
      const pickerKey = JSON.stringify([this.#data.widgetId, field.schema.key]);
      const persistedValues = Array.isArray(current) ? current : [];
      const currentValues = new Set(
        this.#options.registry.multiPickerValues(pickerKey) ?? persistedValues
      );
      summary.textContent = currentValues.size === 0 ? "Unset" : [...currentValues].join(", ");
      summary.setAttribute(
        "aria-label",
        `${field.schema.label} for ${this.#data.target.name}: ${summary.textContent}`
      );
      summary.setAttribute("aria-haspopup", "dialog");
      summary.setAttribute("aria-expanded", "false");
      multi.append(summary);
      const panel = document.createElement("span");
      panel.className = "tree-editor-linked-properties__multi-panel";
      panel.setAttribute("popover", "auto");
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-label", `${field.schema.label} options for ${this.#data.target.name}`);
      const values = new Set(currentValues);
      const options = [...(field.schema.options ?? [])];
      for (const unknown of [...currentValues].filter(
        (value) => !options.some((option) => option.value === value)
      )) {
        options.push({ value: unknown, label: `${unknown} (unknown)` });
      }
      for (const option of options) {
        const label = document.createElement("label");
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = values.has(option.value);
        checkbox.addEventListener("change", () => {
          if (checkbox.checked) {
            values.add(option.value);
          } else {
            values.delete(option.value);
          }
          const selected = [...values];
          summary.textContent = selected.length === 0 ? "Unset" : selected.join(", ");
          summary.setAttribute(
            "aria-label",
            `${field.schema.label} for ${this.#data.target.name}: ${summary.textContent}`
          );
          this.#options.registry.keepMultiPickerOpen(pickerKey, selected);
          void this.#commit(field.schema, selected, multi).catch(() => {
            this.#options.registry.closeMultiPicker(pickerKey);
            this.#options.registry.refreshTarget(this.#data.target.path, "multi-select-error");
          });
        });
        label.append(checkbox, document.createTextNode(option.label));
        panel.append(label);
      }
      panel.addEventListener("toggle", () => {
        const open = panel.matches(":popover-open");
        summary.setAttribute("aria-expanded", String(open));
        if (!open && multi.isConnected) {
          this.#options.registry.closeMultiPicker(pickerKey);
        }
      });
      const openPanel = (): void => {
        if (typeof panel.showPopover !== "function") {
          return;
        }
        const rect = summary.getBoundingClientRect();
        panel.style.insetInlineStart = `${Math.min(rect.left, window.innerWidth - 220)}px`;
        panel.style.insetBlockStart = `${Math.min(rect.bottom + 4, window.innerHeight - 240)}px`;
        panel.showPopover();
      };
      summary.addEventListener("click", () => {
        if (panel.matches(":popover-open")) {
          this.#options.registry.closeMultiPicker(pickerKey);
          panel.hidePopover();
          return;
        }
        this.#options.registry.keepMultiPickerOpen(pickerKey, [...values]);
        openPanel();
      });
      multi.append(panel);
      if (this.#options.registry.multiPickerValues(pickerKey) !== null) {
        window.requestAnimationFrame(() => {
          if (multi.isConnected && !panel.matches(":popover-open")) {
            openPanel();
          }
        });
      }
      return multi;
    }

    if (field.schema.kind === "enum") {
      const select = document.createElement("select");
      const currentValues = new Set(
        Array.isArray(current) ? current : typeof current === "string" ? [current] : []
      );
      if (field.schema.allowUnset !== false) {
        const unset = document.createElement("option");
        unset.value = "";
        unset.textContent = "Unset";
        select.append(unset);
      }
      for (const option of field.schema.options ?? []) {
        const element = document.createElement("option");
        element.value = option.value;
        element.textContent = option.label;
        element.selected = currentValues.has(option.value);
        select.append(element);
      }
      for (const unknown of [...currentValues].filter(
        (value) => !(field.schema.options ?? []).some((option) => option.value === value)
      )) {
        const element = document.createElement("option");
        element.value = unknown;
        element.textContent = `${unknown} (unknown)`;
        element.selected = true;
        element.dataset.unknown = "true";
        select.append(element);
      }
      select.addEventListener("change", () => {
        this.#commit(field.schema, select.value, select);
      });
      return select;
    }

    const input = document.createElement("input");
    input.type = field.schema.kind === "date" ? "date" : field.schema.kind === "number" ? "number" : "text";
    input.value = current === undefined ? "" : String(current);
    input.placeholder = field.displayValue;
    let committedValue = input.value;
    const commit = (): void => {
      if (input.value === committedValue) {
        return;
      }
      const candidate = input.value;
      const parsed = controlValue(field.schema, candidate);
      if (!parsed.ok) {
        input.setCustomValidity(parsed.message);
        input.reportValidity();
        return;
      }
      input.setCustomValidity("");
      committedValue = candidate;
      this.#write(field.schema, parsed.value, input);
    };
    input.addEventListener("change", commit);
    input.addEventListener("blur", commit);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        commit();
      } else if (event.key === "Escape") {
        input.value = current === undefined ? "" : String(current);
        input.setCustomValidity("");
        input.blur();
      }
    });
    return input;
  }

  #commit(
    schema: PropertySchema,
    raw: string | boolean | readonly string[],
    control: HTMLElement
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
    control: HTMLElement
  ): Promise<void> {
    const restoreFocus = this.#focusRestorer(control);
    const operation = this.#options.mutations.commit({
      targetPath: this.#data.target.path,
      propertyKey: schema.key,
      value
    });
    void operation.catch((error: unknown) => this.#options.reportError(String(error))).finally(() => {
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
    const selection = control instanceof HTMLInputElement
      ? { start: control.selectionStart, end: control.selectionEnd }
      : null;
    return () => {
      const current = control.ownerDocument.activeElement;
      if (
        current !== null &&
        current !== control.ownerDocument.body &&
        current !== control.ownerDocument.documentElement &&
        current.getAttribute("aria-label") !== ariaLabel
      ) {
        return;
      }
      const widget = [...control.ownerDocument.querySelectorAll<HTMLElement>(
        ".tree-editor-linked-properties"
      )].find((candidate) => candidate.dataset.widgetId === this.#data.widgetId);
      if (widget === undefined || ariaLabel === null) {
        return;
      }
      const replacement = [...widget.querySelectorAll<HTMLElement>(
        ".tree-editor-linked-properties__control"
      )].find((candidate) => candidate.getAttribute("aria-label") === ariaLabel);
      const focusTarget = replacement?.matches(".tree-editor-linked-properties__multi")
        ? replacement.querySelector<HTMLElement>(".tree-editor-linked-properties__multi-trigger")
        : replacement;
      focusTarget?.focus();
      if (
        selection !== null &&
        focusTarget instanceof HTMLInputElement &&
        focusTarget.type !== "number" &&
        focusTarget.type !== "date"
      ) {
        focusTarget.setSelectionRange(selection.start, selection.end);
      }
    };
  }
}

function widgetData(
  sourcePath: string,
  target: ResolvedLinkedTarget,
  lineFrom: number,
  schemas: readonly PropertySchema[],
  options: LinkedPropertiesExtensionOptions
): WidgetData {
  return {
    widgetId: JSON.stringify([sourcePath, lineFrom, target.path]),
    sourcePath,
    target,
    fields: schemas.map((schema) => {
      const calculation = schema.calculation;
      let parsed: ParsedPropertyValue;
      let calculationError: string | undefined;
      if (calculation === undefined) {
        parsed = parsePropertyValue(schema, options.reader.read(target.path, schema.key));
      } else {
        const result = evaluateCalculation(
          calculation.formula,
          options.valuesForTarget(target.path)
        );
        if (!result.ok) {
          calculationError = result.error;
          parsed = { status: "invalid", raw: calculation.formula, reason: result.error };
        } else {
          const candidate =
            result.value === null || result.value === undefined
              ? undefined
              : schema.kind === "text"
                ? String(result.value)
                : result.value;
          parsed = parsePropertyValue(schema, candidate);
          if (calculation.mode === "materialized" && parsed.status !== "invalid") {
            options.materialize?.(
              target.path,
              schema,
              parsed.status === "valid" ? parsed.value : undefined
            );
          }
        }
      }
      return {
        schema,
        parsed,
        displayValue: formatPropertyValue(parsed),
        status: options.mutations.status(target.path, schema.key),
        calculated: calculation !== undefined,
        calculationError
      };
    }),
    layout: options.layoutForSource(sourcePath)
  };
}

function excludedLines(document: Text): Set<number> {
  const excluded = new Set<number>();
  let fence: { marker: string; length: number } | null = null;
  let frontmatter = document.lines > 0 && document.line(1).text.trim() === "---";
  for (let lineNumber = 1; lineNumber <= document.lines; lineNumber += 1) {
    const text = document.line(lineNumber).text;
    if (frontmatter) {
      excluded.add(lineNumber);
      if (lineNumber > 1 && text.trim() === "---") {
        frontmatter = false;
      }
      continue;
    }
    const match = /^\s*(`{3,}|~{3,})/.exec(text);
    if (fence === null && match?.[1] !== undefined) {
      fence = { marker: match[1][0] ?? "`", length: match[1].length };
      excluded.add(lineNumber);
    } else if (fence !== null) {
      excluded.add(lineNumber);
      const closing = new RegExp(`^\\s*${fence.marker}{${fence.length},}\\s*$`);
      if (closing.test(text)) {
        fence = null;
      }
    }
  }
  return excluded;
}

function buildDecorations(
  view: EditorView,
  options: LinkedPropertiesExtensionOptions
): { decorations: DecorationSet; sourcePath: string | null; targets: Set<string> } {
  const sourcePath = options.sourcePath(view);
  const targets = new Set<string>();
  if (sourcePath === null) {
    return { decorations: Decoration.none, sourcePath, targets };
  }

  const schemas = options.schemasForSource(sourcePath);
  const excluded = excludedLines(view.state.doc);
  const ranges: Range<Decoration>[] = [];
  const visitedLines = new Set<number>();
  for (const visible of view.visibleRanges) {
    let position = visible.from;
    while (position <= visible.to) {
      const line = view.state.doc.lineAt(position);
      if (!visitedLines.has(line.from) && !excluded.has(line.number)) {
        visitedLines.add(line.from);
        const row = parseListRow(line.text, line.from);
        if (row !== null) {
          const resolved = resolveSingleRowTarget(row, sourcePath, options.resolver);
          if (resolved !== null) {
            targets.add(resolved.target.path);
            if (options.layoutForSource(sourcePath) === "table") {
              ranges.push(
                Decoration.line({
                  attributes: { class: "tree-editor-linked-properties-row--table" }
                }).range(line.from)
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
                    options
                  ),
                  options
                ),
                side: 1
              }).range(line.to)
            );
          }
        }
      }
      if (line.to >= visible.to || line.to === view.state.doc.length) {
        break;
      }
      position = line.to + 1;
    }
  }

  return { decorations: Decoration.set(ranges, true), sourcePath, targets };
}

export function createLinkedPropertiesExtension(
  options: LinkedPropertiesExtensionOptions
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
          transaction.effects.some((effect) => effect.is(refreshLinkedProperties))
        );
        if (!update.docChanged && !update.viewportChanged && !refreshRequested) {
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
    { decorations: (plugin) => plugin.decorations }
  );
}
