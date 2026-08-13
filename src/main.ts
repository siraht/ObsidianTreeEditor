import { editorInfoField, MarkdownView, Menu, Modal, Notice, Plugin, TFile } from "obsidian";
import type { EditorView } from "@codemirror/view";
import { compileCalculation, findCalculationCycle } from "./calculations.ts";
import type { PropertySchema, PropertyValue } from "./contracts.ts";
import {
  createLinkedPropertiesExtension,
  LinkedPropertiesViewRegistry
} from "./editor-extension.ts";
import { resolveSingleRowTarget } from "./link-target.ts";
import { PropertyMutationCoordinator } from "./mutation-controller.ts";
import {
  inferPropertySchema,
  normalizeNoteFieldSelections,
  renameNoteFieldSelection,
  schemasForNote
} from "./note-fields.ts";
import {
  layoutForNote,
  normalizeNoteLayouts,
  renameNoteLayout,
  type LinkedFieldsLayout
} from "./note-layouts.ts";
import { ObsidianLinkResolver, ObsidianPropertyStore } from "./obsidian-adapter.ts";
import { parseListRow } from "./rows.ts";
import { normalizePropertySchemas, parsePropertyOptions } from "./schema.ts";

const DEFAULT_SCHEMAS: readonly PropertySchema[] = [
  {
    key: "status",
    label: "Status",
    kind: "enum",
    options: [
      { value: "todo", label: "Todo" },
      { value: "doing", label: "Doing" },
      { value: "done", label: "Done" }
    ],
    allowUnset: true
  },
  {
    key: "priority",
    label: "Priority",
    kind: "enum",
    options: [
      { value: "P0", label: "P0 — Critical" },
      { value: "P1", label: "P1 — High" },
      { value: "P2", label: "P2 — Normal" },
      { value: "P3", label: "P3 — Low" }
    ],
    allowUnset: true
  },
  { key: "due", label: "Due", kind: "date", allowUnset: true },
  { key: "estimate", label: "Estimate", kind: "number", allowUnset: true },
  { key: "done", label: "Done", kind: "boolean", allowUnset: true }
];

interface PluginData {
  schemas?: unknown;
  noteFields?: unknown;
  defaultFields?: unknown;
  noteLayouts?: unknown;
}

interface FieldChoice {
  schema: PropertySchema;
  presentCount: number;
}

class FieldChooserModal extends Modal {
  readonly #sourcePath: string;
  readonly #choices: readonly FieldChoice[];
  readonly #initial: readonly string[];
  readonly #defaults: readonly string[];
  readonly #initialLayout: LinkedFieldsLayout;
  readonly #save: (keys: string[], layout: LinkedFieldsLayout) => Promise<void>;
  readonly #configure: (schema: PropertySchema, selected: readonly string[]) => Promise<void>;
  readonly #createCalculation: (selected: readonly string[], layout: LinkedFieldsLayout) => Promise<void>;
  #selected: string[];
  #layout: LinkedFieldsLayout;

  constructor(
    plugin: TreeEditorLinkedPropertiesPlugin,
    sourcePath: string,
    choices: readonly FieldChoice[],
    selected: readonly string[],
    defaults: readonly string[],
    layout: LinkedFieldsLayout,
    save: (keys: string[], layout: LinkedFieldsLayout) => Promise<void>,
    configure: (schema: PropertySchema, selected: readonly string[]) => Promise<void>,
    createCalculation: (selected: readonly string[], layout: LinkedFieldsLayout) => Promise<void>
  ) {
    super(plugin.app);
    this.#sourcePath = sourcePath;
    this.#choices = choices;
    this.#initial = [...selected];
    this.#selected = [...selected];
    this.#defaults = [...defaults];
    this.#initialLayout = layout;
    this.#layout = layout;
    this.#save = save;
    this.#configure = configure;
    this.#createCalculation = createCalculation;
  }

  onOpen(): void {
    this.modalEl.addClass("tree-editor-field-chooser");
    this.setTitle("Linked fields");
    this.contentEl.replaceChildren();

    const intro = this.contentEl.createDiv({ cls: "tree-editor-field-chooser__intro" });
    intro.createEl("p", {
      text: `Choose the fields shown beside linked items throughout ${this.#sourcePath}.`
    });

    const layout = this.contentEl.createEl("fieldset", {
      cls: "tree-editor-field-chooser__layout"
    });
    layout.createEl("legend", { text: "Field alignment" });
    for (const option of [
      {
        value: "inline",
        title: "After text",
        description: "Keep fields directly after each list item."
      },
      {
        value: "table",
        title: "Aligned columns",
        description: "Pin fields to the row end and scroll overflowing columns together."
      }
    ] as const) {
      const choice = layout.createEl("label", { cls: "tree-editor-field-chooser__layout-choice" });
      const radio = choice.createEl("input", {
        type: "radio",
        attr: { name: "tree-editor-linked-fields-layout", value: option.value }
      });
      radio.checked = this.#layout === option.value;
      radio.addEventListener("change", () => {
        if (radio.checked) {
          this.#layout = option.value;
        }
      });
      const copy = choice.createEl("span");
      copy.createEl("strong", { text: option.title });
      copy.createEl("small", { text: option.description });
    }
    intro.createEl("p", {
      cls: "tree-editor-field-chooser__hint",
      text: "Changes apply to this note only. Fields detected in its linked notes appear first."
    });

    const search = this.contentEl.createEl("input", {
      type: "search",
      cls: "tree-editor-field-chooser__search",
      attr: { placeholder: "Find a frontmatter field…", "aria-label": "Find a frontmatter field" }
    });
    const summary = this.contentEl.createDiv({ cls: "tree-editor-field-chooser__summary" });
    const list = this.contentEl.createDiv({ cls: "tree-editor-field-chooser__list" });

    const render = (): void => {
      const query = search.value.trim().toLocaleLowerCase();
      list.replaceChildren();
      summary.textContent = `${this.#selected.length} field${this.#selected.length === 1 ? "" : "s"} visible`;
      const filtered = this.#choices.filter(
        ({ schema }) =>
          query === "" ||
          schema.label.toLocaleLowerCase().includes(query) ||
          schema.key.toLocaleLowerCase().includes(query)
      );
      if (filtered.length === 0) {
        list.createDiv({ cls: "tree-editor-field-chooser__empty", text: "No matching fields" });
        return;
      }
      for (const { schema, presentCount } of filtered) {
        const row = list.createDiv({ cls: "tree-editor-field-chooser__row" });
        const checkbox = row.createEl("input", { type: "checkbox" });
        const checkboxId = `tree-editor-field-${schema.key.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
        checkbox.id = checkboxId;
        checkbox.checked = this.#selected.includes(schema.key);
        checkbox.setAttribute("aria-label", `Show ${schema.label}`);
        const copy = row.createEl("label", {
          cls: "tree-editor-field-chooser__copy",
          attr: { for: checkboxId }
        });
        copy.createEl("span", { cls: "tree-editor-field-chooser__label", text: schema.label });
        copy.createEl("span", {
          cls: "tree-editor-field-chooser__meta",
          text: schema.calculation === undefined
            ? `${schema.key} · ${schema.kind}${presentCount > 0 ? ` · in ${presentCount} linked note${presentCount === 1 ? "" : "s"}` : ""}`
            : `${schema.key} · ${schema.calculation.mode === "virtual" ? "virtual" : "saved"} calculation · ${schema.kind}`
        });
        const configure = row.createEl("button", {
          cls: "tree-editor-field-chooser__configure",
          text: "Edit",
          attr: {
            "aria-label": `Configure ${schema.label} control`,
            title: schema.calculation === undefined
              ? "Configure label, control type, and options"
              : "Configure formula, result type, and storage"
          }
        });
        configure.addEventListener("click", () => {
          configure.disabled = true;
          void this.#save(this.#selected, this.#layout)
            .then(() => {
              this.close();
              return this.#configure(schema, this.#selected);
            })
            .catch(() => {
              configure.disabled = false;
            });
        });
        const selectedIndex = this.#selected.indexOf(schema.key);
        const order = row.createEl("span", { cls: "tree-editor-field-chooser__order" });
        if (selectedIndex >= 0) {
          const up = order.createEl("button", {
            text: "↑",
            attr: { "aria-label": `Move ${schema.label} earlier`, title: "Move earlier" }
          });
          up.disabled = selectedIndex === 0;
          up.addEventListener("click", () => {
            const previous = this.#selected[selectedIndex - 1];
            if (previous !== undefined) {
              this.#selected[selectedIndex - 1] = schema.key;
              this.#selected[selectedIndex] = previous;
              render();
            }
          });
          order.createEl("span", {
            cls: "tree-editor-field-chooser__position",
            text: String(selectedIndex + 1)
          });
          const down = order.createEl("button", {
            text: "↓",
            attr: { "aria-label": `Move ${schema.label} later`, title: "Move later" }
          });
          down.disabled = selectedIndex === this.#selected.length - 1;
          down.addEventListener("click", () => {
            const next = this.#selected[selectedIndex + 1];
            if (next !== undefined) {
              this.#selected[selectedIndex + 1] = schema.key;
              this.#selected[selectedIndex] = next;
              render();
            }
          });
        }
        checkbox.addEventListener("change", () => {
          if (checkbox.checked) {
            this.#selected.push(schema.key);
          } else {
            this.#selected = this.#selected.filter((key) => key !== schema.key);
          }
          render();
        });
      }
    };
    search.addEventListener("input", render);
    render();

    const actions = this.contentEl.createDiv({ cls: "tree-editor-field-chooser__actions" });
    const createCalculation = actions.createEl("button", { text: "New calculation" });
    createCalculation.addEventListener("click", () => {
      createCalculation.disabled = true;
      void this.#save(this.#selected, this.#layout)
        .then(() => {
          this.close();
          return this.#createCalculation(this.#selected, this.#layout);
        })
        .catch(() => {
          createCalculation.disabled = false;
        });
    });
    const reset = actions.createEl("button", { text: "Use defaults" });
    reset.addEventListener("click", () => {
      this.#selected = [...this.#defaults];
      render();
    });
    const cancel = actions.createEl("button", { text: "Cancel" });
    cancel.addEventListener("click", () => {
      this.#selected = [...this.#initial];
      this.#layout = this.#initialLayout;
      this.close();
    });
    const apply = actions.createEl("button", { cls: "mod-cta", text: "Apply to this note" });
    apply.addEventListener("click", () => {
      apply.disabled = true;
      void this.#save(this.#selected, this.#layout).then(() => this.close()).catch(() => {
        apply.disabled = false;
      });
    });
    window.setTimeout(() => search.focus(), 0);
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
    reset: (() => Promise<void>) | null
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
      text: "This control definition is shared across notes. Visibility remains note-specific."
    });

    const field = (labelText: string): { row: HTMLElement; body: HTMLElement } => {
      const row = this.contentEl.createDiv({ cls: "tree-editor-field-schema__row" });
      row.createEl("label", { cls: "tree-editor-field-schema__label", text: labelText });
      return { row, body: row.createDiv({ cls: "tree-editor-field-schema__body" }) };
    };

    const labelField = field("Display label");
    const label = labelField.body.createEl("input", { type: "text" });
    label.value = this.#schema.label;
    label.setAttribute("aria-label", "Field display label");

    const kindField = field("Control type");
    const kind = kindField.body.createEl("select", { attr: { "aria-label": "Field control type" } });
    for (const [value, text] of [
      ["text", "Text"],
      ["number", "Number"],
      ["boolean", "Boolean"],
      ["date", "Date"],
      ["enum", "Dropdown"],
      ["multi-enum", "Multi-select"]
    ] as const) {
      kind.createEl("option", { value, text });
    }
    kind.value = this.#schema.kind;

    const unsetField = field("Empty values");
    const unsetLabel = unsetField.body.createEl("label", { cls: "tree-editor-field-schema__check" });
    const allowUnset = unsetLabel.createEl("input", { type: "checkbox" });
    allowUnset.checked = this.#schema.allowUnset !== false;
    unsetLabel.append(document.createTextNode("Allow clearing this field"));

    const optionsField = field("Dropdown options");
    const options = optionsField.body.createEl("textarea", {
      attr: {
        rows: "7",
        "aria-label": "Dropdown options",
        placeholder: "todo | To do\ndoing | In progress\ndone | Done"
      }
    });
    options.value = (this.#schema.options ?? [])
      .map((option) => `${option.value}${option.label === option.value ? "" : ` | ${option.label}`}`)
      .join("\n");
    optionsField.body.createDiv({
      cls: "tree-editor-field-chooser__hint",
      text: "One value per line. Add “| Label” when the visible label should differ."
    });
    const syncOptionsVisibility = (): void => {
      optionsField.row.toggleClass("is-hidden", kind.value !== "enum" && kind.value !== "multi-enum");
    };
    kind.addEventListener("change", syncOptionsVisibility);
    syncOptionsVisibility();

    const error = this.contentEl.createDiv({ cls: "tree-editor-field-schema__error" });
    error.setAttribute("role", "alert");
    const actions = this.contentEl.createDiv({ cls: "tree-editor-field-chooser__actions" });
    if (this.#configured && this.#reset !== null) {
      const reset = actions.createEl("button", { text: "Reset to detected type" });
      reset.addEventListener("click", () => {
        reset.disabled = true;
        void this.#reset?.().then(() => this.close()).catch((failure: unknown) => {
          error.textContent = String(failure);
          reset.disabled = false;
        });
      });
    }
    const cancel = actions.createEl("button", { text: "Cancel" });
    cancel.addEventListener("click", () => this.close());
    const save = actions.createEl("button", { cls: "mod-cta", text: "Save control" });
    save.addEventListener("click", () => {
      const normalizedLabel = label.value.trim() || this.#schema.key;
      const normalizedOptions = parsePropertyOptions(options.value);
      if ((kind.value === "enum" || kind.value === "multi-enum") && normalizedOptions.length === 0) {
        error.textContent = "Add at least one dropdown option.";
        options.focus();
        return;
      }
      const schema: PropertySchema = {
        key: this.#schema.key,
        label: normalizedLabel,
        kind: kind.value as PropertySchema["kind"],
        allowUnset: allowUnset.checked
      };
      if (schema.kind === "enum" || schema.kind === "multi-enum") {
        schema.options = normalizedOptions;
      }
      save.disabled = true;
      void this.#save(schema).then(() => this.close()).catch((failure: unknown) => {
        error.textContent = String(failure);
        save.disabled = false;
      });
    });
    window.setTimeout(() => label.focus(), 0);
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
    deleteCalculation: (() => Promise<void>) | null
  ) {
    super(plugin.app);
    this.#schema = schema;
    this.#save = save;
    this.#delete = deleteCalculation;
  }

  onOpen(): void {
    this.modalEl.addClass("tree-editor-field-schema");
    this.setTitle(this.#schema === null ? "New calculated field" : `Configure ${this.#schema.key}`);
    this.contentEl.replaceChildren();
    this.contentEl.createEl("p", {
      cls: "tree-editor-field-chooser__hint",
      text: "Formulas read the linked note's frontmatter. They cannot run JavaScript or modify other fields."
    });

    const field = (labelText: string): { row: HTMLElement; body: HTMLElement } => {
      const row = this.contentEl.createDiv({ cls: "tree-editor-field-schema__row" });
      row.createEl("label", { cls: "tree-editor-field-schema__label", text: labelText });
      return { row, body: row.createDiv({ cls: "tree-editor-field-schema__body" }) };
    };

    const keyField = field("Field key");
    const key = keyField.body.createEl("input", {
      type: "text",
      attr: {
        "aria-label": "Calculated field key",
        placeholder: "total_cost"
      }
    });
    key.value = this.#schema?.key ?? "";
    key.disabled = this.#schema !== null;
    keyField.body.createDiv({
      cls: "tree-editor-field-chooser__hint",
      text: "For a saved calculation, this is also the frontmatter output key."
    });

    const labelField = field("Display label");
    const label = labelField.body.createEl("input", {
      type: "text",
      attr: { "aria-label": "Calculated field display label", placeholder: "Total cost" }
    });
    label.value = this.#schema?.label ?? "";

    const kindField = field("Result type");
    const kind = kindField.body.createEl("select", {
      attr: { "aria-label": "Calculated field result type" }
    });
    for (const [value, text] of [
      ["number", "Number"],
      ["text", "Text"],
      ["boolean", "Boolean"],
      ["date", "Date"]
    ] as const) {
      kind.createEl("option", { value, text });
    }
    kind.value = this.#schema?.kind ?? "number";

    const formulaField = field("Formula");
    const formula = formulaField.body.createEl("textarea", {
      attr: {
        rows: "5",
        "aria-label": "Calculated field formula",
        placeholder: "round(hours * hourly_rate, 2)"
      }
    });
    formula.value = this.#schema?.calculation?.formula ?? "";
    formulaField.body.createDiv({
      cls: "tree-editor-field-chooser__hint",
      text: "Use field names directly, or {field name} for keys with spaces. Operators: + − × ÷ %, comparisons, &&, ||, !. Functions: if, coalesce, round, min, max, sum, average, abs, ceil, floor, length, concat, lower, upper."
    });

    const modeField = field("Storage");
    const mode = modeField.body.createEl("select", {
      attr: { "aria-label": "Calculated field storage mode" }
    });
    mode.createEl("option", { value: "virtual", text: "Virtual — display only" });
    mode.createEl("option", { value: "materialized", text: "Saved — keep output in frontmatter" });
    mode.value = this.#schema?.calculation?.mode ?? "virtual";
    modeField.body.createDiv({
      cls: "tree-editor-field-chooser__hint",
      text: "Virtual values never touch the note. Saved values automatically synchronize this field key."
    });

    const error = this.contentEl.createDiv({ cls: "tree-editor-field-schema__error" });
    error.setAttribute("role", "alert");
    const actions = this.contentEl.createDiv({ cls: "tree-editor-field-chooser__actions" });
    if (this.#delete !== null) {
      const remove = actions.createEl("button", { text: "Delete calculation" });
      remove.addEventListener("click", () => {
        remove.disabled = true;
        void this.#delete?.().then(() => this.close()).catch((failure: unknown) => {
          error.textContent = String(failure);
          remove.disabled = false;
        });
      });
    }
    const cancel = actions.createEl("button", { text: "Cancel" });
    cancel.addEventListener("click", () => this.close());
    const save = actions.createEl("button", { cls: "mod-cta", text: "Save calculation" });
    save.addEventListener("click", () => {
      const normalizedKey = key.value.trim();
      if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/u.test(normalizedKey) || normalizedKey === "position") {
        error.textContent = "Use a field key beginning with a letter or underscore; then use letters, numbers, dots, dashes, or underscores.";
        key.focus();
        return;
      }
      let compiled: ReturnType<typeof compileCalculation>;
      try {
        compiled = compileCalculation(formula.value);
      } catch (failure) {
        error.textContent = String(failure);
        formula.focus();
        return;
      }
      if (compiled.dependencies.includes(normalizedKey)) {
        error.textContent = "A calculation cannot read its own output key.";
        formula.focus();
        return;
      }
      const schema: PropertySchema = {
        key: normalizedKey,
        label: label.value.trim() || normalizedKey,
        kind: kind.value as PropertySchema["kind"],
        allowUnset: true,
        calculation: {
          formula: formula.value.trim(),
          mode: mode.value as "virtual" | "materialized"
        }
      };
      save.disabled = true;
      void this.#save(schema).then(() => this.close()).catch((failure: unknown) => {
        error.textContent = String(failure);
        save.disabled = false;
      });
    });
    window.setTimeout(() => (this.#schema === null ? key : formula).focus(), 0);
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
  #schemaCatalog = new Map<string, PropertySchema>();
  #noteFields: Record<string, string[]> = {};
  #noteLayouts: Record<string, LinkedFieldsLayout> = {};
  #defaultFields: string[] = ["status"];
  #catalogTimer: number | null = null;
  readonly #materializations = new Map<string, string>();

  async onload(): Promise<void> {
    const data = (await this.loadData()) as PluginData | null;
    const normalized = normalizePropertySchemas(data?.schemas ?? DEFAULT_SCHEMAS);
    let safeSchemas = normalized.schemas;
    while (true) {
      const cycle = findCalculationCycle(
        safeSchemas.flatMap((schema) => schema.calculation === undefined
          ? []
          : [{ key: schema.key, formula: schema.calculation.formula }])
      );
      if (cycle === null) break;
      const cyclicKeys = new Set(cycle);
      console.warn("Tree Editor Linked Properties ignored cyclic calculations", cycle);
      safeSchemas = safeSchemas.filter((schema) => !cyclicKeys.has(schema.key));
    }
    this.#configuredSchemas = safeSchemas.length > 0 ? safeSchemas : [...DEFAULT_SCHEMAS];
    this.#noteFields = normalizeNoteFieldSelections(data?.noteFields);
    this.#noteLayouts = normalizeNoteLayouts(data?.noteLayouts);
    this.#defaultFields = Array.isArray(data?.defaultFields)
      ? data.defaultFields.filter((key): key is string => typeof key === "string")
      : ["status"];
    if (normalized.issues.length > 0) {
      console.warn("Tree Editor Linked Properties ignored invalid schema entries", normalized.issues);
    }

    this.#store = new ObsidianPropertyStore(this.app);
    this.#resolver = new ObsidianLinkResolver(this.app);
    this.#rebuildSchemaCatalog();
    this.#mutations = new PropertyMutationCoordinator({
      reader: this.#store,
      writer: this.#store,
      onStateChanged: (targetPath) => this.#registry.refreshTarget(targetPath, "mutation")
    });

    this.registerEditorExtension(
      createLinkedPropertiesExtension({
        resolver: this.#resolver,
        reader: this.#store,
        mutations: this.#mutations,
        registry: this.#registry,
        sourcePath(view: EditorView): string | null {
          return view.state.field(editorInfoField, false)?.file?.path ?? null;
        },
        schemasForSource: (sourcePath) =>
          schemasForNote(
            sourcePath,
            [...this.#schemaCatalog.values()],
            this.#noteFields,
            this.#defaultFields
          ),
        valuesForTarget: (targetPath) => this.#store.entries(targetPath),
        materialize: (targetPath, schema, value) =>
          this.#materializeCalculation(targetPath, schema, value),
        layoutForSource: (sourcePath) => layoutForNote(sourcePath, this.#noteLayouts),
        chooseFields: (sourcePath) => this.openFieldChooser(sourcePath),
        reportError: (message) => new Notice(message)
      })
    );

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
      }
    });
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
      }
    });
    this.addCommand({
      id: "undo-last-linked-property-change",
      name: "Undo last linked property change",
      checkCallback: (checking) => {
        if (!this.#mutations.canUndo()) {
          return false;
        }
        if (!checking) {
          void this.#mutations.undoLast().then((undone) => {
            if (undone) {
              new Notice("Reverted the last linked property change");
            }
          }).catch((error: unknown) => new Notice(`Could not revert: ${String(error)}`));
        }
        return true;
      }
    });

    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu: Menu, _editor, view) => {
        if (view instanceof MarkdownView && view.file !== null) {
          menu.addItem((item) =>
            item
              .setTitle("Choose linked fields for this note")
              .setIcon("list-filter")
              .onClick(() => this.openFieldChooser(view.file?.path ?? ""))
          );
          menu.addItem((item) =>
            item
              .setTitle("Toggle linked fields alignment")
              .setIcon("columns-3")
              .onClick(() => void this.#toggleLayout(view.file?.path ?? ""))
          );
        }
      })
    );
    this.registerEvent(
      this.app.metadataCache.on("changed", (file) => {
        this.#mutations.clearTargetStatuses(file.path);
        this.#registry.refreshTarget(file.path, "changed");
        this.#scheduleCatalogRefresh();
      })
    );
    this.registerEvent(
      this.app.metadataCache.on("deleted", (file) => {
        this.#registry.refreshTarget(file.path, "deleted");
        this.#scheduleCatalogRefresh();
      })
    );
    this.registerEvent(
      this.app.metadataCache.on("resolve", (file) => this.#registry.refreshSource(file.path, "resolve"))
    );
    this.registerEvent(
      this.app.metadataCache.on("resolved", () => {
        this.#rebuildSchemaCatalog();
        this.#registry.refreshAll("resolved");
      })
    );
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        if (!(file instanceof TFile)) {
          return;
        }
        this.#registry.refreshRenamed(oldPath, file.path);
        const fieldsRenamed = renameNoteFieldSelection(this.#noteFields, oldPath, file.path);
        const layoutRenamed = renameNoteLayout(this.#noteLayouts, oldPath, file.path);
        if (fieldsRenamed || layoutRenamed) {
          void this.#savePluginData();
        }
      })
    );
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        if (file instanceof TFile) {
          this.#registry.refreshTarget(file.path, "vault-delete");
          if (this.#noteFields[file.path] !== undefined) {
            delete this.#noteFields[file.path];
          }
          if (this.#noteLayouts[file.path] !== undefined) {
            delete this.#noteLayouts[file.path];
          }
          void this.#savePluginData();
        }
      })
    );
  }

  onunload(): void {
    if (this.#catalogTimer !== null) {
      window.clearTimeout(this.#catalogTimer);
    }
  }

  openFieldChooser(sourcePath: string): void {
    if (sourcePath === "") {
      return;
    }
    this.#rebuildSchemaCatalog();
    const targets = this.#linkedTargets(sourcePath);
    const present = new Map<string, number>();
    for (const targetPath of targets) {
      for (const key of Object.keys(this.#store.entries(targetPath))) {
        present.set(key, (present.get(key) ?? 0) + 1);
      }
    }
    const selected = this.#noteFields[sourcePath] ?? this.#defaultFields;
    const choices = [...this.#schemaCatalog.values()]
      .filter((schema) => present.has(schema.key) || selected.includes(schema.key) || this.#configuredSchemas.some((entry) => entry.key === schema.key))
      .map((schema) => ({ schema, presentCount: present.get(schema.key) ?? 0 }))
      .sort((left, right) =>
        Number(right.presentCount > 0) - Number(left.presentCount > 0) ||
        left.schema.label.localeCompare(right.schema.label)
      );
    new FieldChooserModal(
      this,
      sourcePath,
      choices,
      selected,
      this.#defaultFields,
      layoutForNote(sourcePath, this.#noteLayouts),
      async (keys, layout) => {
        this.#noteFields[sourcePath] = keys;
        this.#noteLayouts[sourcePath] = layout;
        await this.#savePluginData();
        this.#registry.refreshSource(sourcePath, "field-selection");
      },
      async (schema) => this.#openFieldSchema(sourcePath, schema),
      async () => this.#openCalculation(sourcePath, null)
    ).open();
  }

  async #toggleLayout(sourcePath: string): Promise<void> {
    if (sourcePath === "") {
      return;
    }
    const next = layoutForNote(sourcePath, this.#noteLayouts) === "inline" ? "table" : "inline";
    this.#noteLayouts[sourcePath] = next;
    await this.#savePluginData();
    this.#registry.refreshSource(sourcePath, "layout-toggle");
    new Notice(next === "table" ? "Linked fields aligned in columns" : "Linked fields placed after text");
  }

  async #openFieldSchema(sourcePath: string, schema: PropertySchema): Promise<void> {
    if (schema.calculation !== undefined) {
      this.#openCalculation(sourcePath, schema);
      return;
    }
    const configured = this.#configuredSchemas.some((entry) => entry.key === schema.key);
    new FieldSchemaModal(
      this,
      schema,
      configured,
      async (updated) => {
        const index = this.#configuredSchemas.findIndex((entry) => entry.key === updated.key);
        if (index < 0) {
          this.#configuredSchemas.push(updated);
        } else {
          this.#configuredSchemas[index] = updated;
        }
        this.#rebuildSchemaCatalog();
        await this.#savePluginData();
        this.#registry.refreshAll("schema-configured");
        window.setTimeout(() => this.openFieldChooser(sourcePath), 0);
      },
      configured
        ? async () => {
            this.#configuredSchemas = this.#configuredSchemas.filter(
              (entry) => entry.key !== schema.key
            );
            this.#rebuildSchemaCatalog();
            await this.#savePluginData();
            this.#registry.refreshAll("schema-reset");
            window.setTimeout(() => this.openFieldChooser(sourcePath), 0);
          }
        : null
    ).open();
  }

  #openCalculation(sourcePath: string, existing: PropertySchema | null): void {
    new CalculationFieldModal(
      this,
      existing,
      async (schema) => {
        const index = this.#configuredSchemas.findIndex((entry) => entry.key === schema.key);
        if (index < 0 && this.#schemaCatalog.has(schema.key)) {
          throw new Error(`A field named ${schema.key} already exists`);
        }
        const nextSchemas = [...this.#configuredSchemas];
        if (index < 0) {
          nextSchemas.push(schema);
        } else {
          nextSchemas[index] = schema;
        }
        const cycle = findCalculationCycle(
          nextSchemas.flatMap((entry) => entry.calculation === undefined
            ? []
            : [{ key: entry.key, formula: entry.calculation.formula }])
        );
        if (cycle !== null) {
          throw new Error(`Calculated fields form a dependency cycle: ${cycle.join(" → ")}`);
        }
        this.#configuredSchemas = nextSchemas;
        const selected = this.#noteFields[sourcePath] ?? [...this.#defaultFields];
        if (!selected.includes(schema.key)) {
          this.#noteFields[sourcePath] = [...selected, schema.key];
        }
        this.#rebuildSchemaCatalog();
        await this.#savePluginData();
        this.#registry.refreshAll("calculation-configured");
        window.setTimeout(() => this.openFieldChooser(sourcePath), 0);
      },
      existing === null
        ? null
        : async () => {
            this.#configuredSchemas = this.#configuredSchemas.filter(
              (entry) => entry.key !== existing.key
            );
            if (existing.calculation?.mode === "virtual") {
              for (const [path, keys] of Object.entries(this.#noteFields)) {
                this.#noteFields[path] = keys.filter((key) => key !== existing.key);
              }
            }
            this.#rebuildSchemaCatalog();
            await this.#savePluginData();
            this.#registry.refreshAll("calculation-deleted");
            window.setTimeout(() => this.openFieldChooser(sourcePath), 0);
          }
    ).open();
  }

  #linkedTargets(sourcePath: string): Set<string> {
    const targets = new Set<string>();
    const active = this.app.workspace.getActiveViewOfType(MarkdownView);
    const text = active?.file?.path === sourcePath ? active.editor.getValue() : null;
    if (typeof text !== "string") {
      return targets;
    }
    let offset = 0;
    for (const line of text.split("\n")) {
      const row = parseListRow(line, offset);
      if (row !== null) {
        const resolved = resolveSingleRowTarget(row, sourcePath, this.#resolver);
        if (resolved !== null) {
          targets.add(resolved.target.path);
        }
      }
      offset += line.length + 1;
    }
    return targets;
  }

  #rebuildSchemaCatalog(): void {
    const valuesByKey = new Map<string, unknown[]>();
    for (const file of this.app.vault.getMarkdownFiles()) {
      for (const [key, value] of Object.entries(this.#store.entries(file.path))) {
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
    this.#schemaCatalog = catalog;
  }

  #scheduleCatalogRefresh(): void {
    if (this.#catalogTimer !== null) {
      window.clearTimeout(this.#catalogTimer);
    }
    this.#catalogTimer = window.setTimeout(() => {
      this.#catalogTimer = null;
      this.#rebuildSchemaCatalog();
    }, 250);
  }

  #materializeCalculation(
    targetPath: string,
    schema: PropertySchema,
    value: PropertyValue | undefined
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
      void this.#mutations.commit({ targetPath, propertyKey: schema.key, value }).catch(
        (error: unknown) => {
          if (this.#materializations.get(mutationKey) === desired) {
            this.#materializations.delete(mutationKey);
          }
          new Notice(`Could not update calculated field ${schema.label}: ${String(error)}`);
        }
      );
    }, 0);
  }

  async #savePluginData(): Promise<void> {
    await this.saveData({
      schemas: this.#configuredSchemas,
      noteFields: this.#noteFields,
      noteLayouts: this.#noteLayouts,
      defaultFields: this.#defaultFields
    } satisfies PluginData);
  }
}
