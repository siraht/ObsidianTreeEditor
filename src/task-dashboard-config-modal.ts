import { Modal, Notice, type App } from "obsidian";
import type { DashboardSpec } from "./task-dashboard-config.ts";

export class TaskDashboardConfigModal extends Modal {
  #spec: DashboardSpec;
  readonly #availableFields: readonly string[];
  readonly #save: (spec: DashboardSpec) => Promise<void>;
  #queue: Promise<void> = Promise.resolve();

  constructor(
    app: App,
    spec: DashboardSpec,
    availableFields: readonly string[],
    save: (spec: DashboardSpec) => Promise<void>,
  ) {
    super(app);
    this.#spec = structuredClone(spec);
    this.#availableFields = [...availableFields];
    this.#save = save;
  }

  onOpen(): void {
    this.modalEl.addClass("tree-dashboard-config-modal");
    this.setTitle("Task dashboard");
    this.contentEl.empty();
    this.contentEl.createEl("p", {
      cls: "tree-dashboard-config-modal__intro",
      text: "Every change applies immediately. Close this window when you are finished.",
    });
    if (this.#spec.kind === "third-space-week") this.#renderThirdSpace();
    else this.#renderGeneric();
    this.#renderFields();
  }

  #renderThirdSpace(): void {
    if (this.#spec.kind !== "third-space-week") return;
    const section = this.contentEl.createDiv({ cls: "tree-dashboard-config-modal__section" });
    section.createEl("h3", { text: "Weekly view" });
    const sortLabel = section.createEl("label");
    sortLabel.createSpan({ text: "Task order" });
    const sort = sortLabel.createEl("select", { attr: { "aria-label": "Task order" } });
    for (const [value, label] of [
      ["configured", "Configured checklist order"],
      ["timeline", "Live timeline urgency"],
      ["impact", "Impact / priority"],
    ] as const) {
      const option = sort.createEl("option", { text: label, value });
      option.selected = this.#spec.sortMode === value;
    }
    sort.addEventListener("change", () => {
      if (this.#spec.kind !== "third-space-week") return;
      this.#spec = {
        ...this.#spec,
        sortMode: sort.value as "configured" | "timeline" | "impact",
      };
      this.#persist();
    });
    const emptyLabel = section.createEl("label", { cls: "tree-dashboard-config-modal__check" });
    const empty = emptyLabel.createEl("input", { type: "checkbox" });
    empty.checked = this.#spec.showEmpty;
    emptyLabel.createSpan({ text: "Show empty phases" });
    empty.addEventListener("change", () => {
      if (this.#spec.kind !== "third-space-week") return;
      this.#spec = { ...this.#spec, showEmpty: empty.checked };
      this.#persist();
    });
  }

  #renderGeneric(): void {
    if (this.#spec.kind !== "generic") return;
    const section = this.contentEl.createDiv({ cls: "tree-dashboard-config-modal__section" });
    section.createEl("h3", { text: "Source and grouping" });
    this.#textSetting(section, "Source folder", this.#spec.source, (source) => {
      if (this.#spec.kind === "generic" && source !== "") {
        this.#spec = { ...this.#spec, source };
        this.#persist();
      }
    });
    this.#textSetting(section, "Group by property", this.#spec.groupBy ?? "", (groupBy) => {
      if (this.#spec.kind === "generic") {
        this.#spec = { ...this.#spec, groupBy: groupBy || null };
        this.#persist();
      }
    });
    this.#textSetting(section, "Group order (comma-separated)", this.#spec.groupOrder.join(", "), (value) => {
      if (this.#spec.kind === "generic") {
        this.#spec = {
          ...this.#spec,
          groupOrder: value.split(",").map((entry) => entry.trim()).filter(Boolean),
        };
        this.#persist();
      }
    });
    const multiLabel = section.createEl("label", { cls: "tree-dashboard-config-modal__check" });
    const multi = multiLabel.createEl("input", { type: "checkbox" });
    multi.checked = this.#spec.multiValueGroups;
    multiLabel.createSpan({ text: "Put array values in separate groups" });
    multi.addEventListener("change", () => {
      if (this.#spec.kind !== "generic") {
        return;
      }
      this.#spec = { ...this.#spec, multiValueGroups: multi.checked };
      this.#persist();
    });

    section.createEl("h3", { text: "Sort" });
    const first = this.#spec.sort[0];
    this.#textSetting(section, "Primary sort property", first?.field ?? "", (field) => {
      if (this.#spec.kind !== "generic") return;
      const next = field === "" ? [] : [{ field, direction: first?.direction ?? "asc" } as const];
      this.#spec = { ...this.#spec, sort: next };
      this.#persist();
    });
    const directionLabel = section.createEl("label");
    directionLabel.createSpan({ text: "Primary sort direction" });
    const direction = directionLabel.createEl("select", {
      attr: { "aria-label": "Primary sort direction" },
    });
    direction.createEl("option", { text: "Ascending", value: "asc" });
    direction.createEl("option", { text: "Descending", value: "desc" });
    direction.value = first?.direction ?? "asc";
    direction.disabled = first === undefined;
    direction.addEventListener("change", () => {
      if (this.#spec.kind !== "generic" || this.#spec.sort[0] === undefined) return;
      this.#spec = {
        ...this.#spec,
        sort: [{ ...this.#spec.sort[0], direction: direction.value as "asc" | "desc" }, ...this.#spec.sort.slice(1)],
      };
      this.#persist();
    });
  }

  #textSetting(
    section: HTMLElement,
    label: string,
    value: string,
    save: (value: string) => void,
  ): void {
    const wrapper = section.createEl("label");
    wrapper.createSpan({ text: label });
    const input = wrapper.createEl("input", { type: "text", value });
    input.addEventListener("change", () => save(input.value.trim()));
  }

  #renderFields(): void {
    const section = this.contentEl.createDiv({ cls: "tree-dashboard-config-modal__section" });
    section.createEl("h3", { text: "Visible properties" });
    if (this.#availableFields.length === 0) {
      section.createEl("p", { text: "No properties were found in this dashboard yet." });
      return;
    }
    const fields = section.createDiv({ cls: "tree-dashboard-config-modal__fields" });
    for (const field of this.#availableFields) {
      const label = fields.createEl("label", { cls: "tree-dashboard-config-modal__check" });
      const checkbox = label.createEl("input", { type: "checkbox" });
      checkbox.checked = this.#spec.fields.includes(field);
      label.createSpan({ text: field });
      checkbox.addEventListener("change", () => {
        const selected = checkbox.checked
          ? [...this.#spec.fields, field]
          : this.#spec.fields.filter((key) => key !== field);
        this.#spec = { ...this.#spec, fields: [...new Set(selected)] };
        this.#persist();
      });
    }
  }

  #persist(): void {
    const snapshot = structuredClone(this.#spec);
    this.#queue = this.#queue
      .then(() => this.#save(snapshot))
      .catch((error: unknown) => {
        new Notice(`Could not update dashboard: ${String(error)}`);
      });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
