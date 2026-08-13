// @vitest-environment jsdom
// Feature-Spec: ObsidianTreeEditor.LinkedProperties OTE-LP-001
// Feature-Spec: ObsidianTreeEditor.LinkedProperties OTE-LP-002
// Feature-Spec: ObsidianTreeEditor.LinkedProperties OTE-LP-003
// Feature-Spec: ObsidianTreeEditor.LinkedProperties OTE-LP-004
// Feature-Spec: ObsidianTreeEditor.LinkedProperties OTE-LP-005
// Feature-Spec: ObsidianTreeEditor.LinkedProperties OTE-LP-006
// Feature-Spec: ObsidianTreeEditor.LinkedProperties OTE-LP-007
// Feature-Spec: ObsidianTreeEditor.LinkedProperties OTE-LP-008
// Feature-Spec: ObsidianTreeEditor.LinkedProperties OTE-LP-009
// Feature-Spec: ObsidianTreeEditor.LinkedProperties OTE-LP-010
// Feature-Spec: ObsidianTreeEditor.LinkedProperties OTE-LP-011
// Feature-Spec: ObsidianTreeEditor.LinkedProperties OTE-LP-012

import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LinkedPropertyWriter, PropertySchema } from "./contracts.ts";
import {
  createLinkedPropertiesExtension,
  LinkedPropertiesViewRegistry,
} from "./editor-extension.ts";
import { MemoryLinkedPropertyStore } from "./memory-store.ts";
import { PropertyMutationCoordinator } from "./mutation-controller.ts";

interface MountedEditor {
  parent: HTMLElement;
  registry: LinkedPropertiesViewRegistry;
  reportError: ReturnType<typeof vi.fn>;
  store: MemoryLinkedPropertyStore;
}

let view: EditorView | undefined;

afterEach(() => {
  view?.destroy();
  view = undefined;
  document.body.replaceChildren();
});

function mount(
  schemas: readonly PropertySchema[],
  seed: Record<string, unknown>,
  options: {
    doc?: string;
    sourcePath?: string | null;
    writer?: LinkedPropertyWriter;
  } = {},
): MountedEditor {
  const registry = new LinkedPropertiesViewRegistry();
  const store = new MemoryLinkedPropertyStore({ "notes/A.md": seed });
  const mutations = new PropertyMutationCoordinator({
    reader: store,
    writer: options.writer ?? store,
    onStateChanged: (targetPath) => registry.refreshTarget(targetPath),
  });
  const reportError = vi.fn();
  const parent = document.body.appendChild(document.createElement("div"));
  view = new EditorView({
    parent,
    state: EditorState.create({
      doc: options.doc ?? "- [[A]]",
      extensions: [
        createLinkedPropertiesExtension({
          resolver: { resolve: () => ({ path: "notes/A.md", name: "A" }) },
          reader: store,
          mutations,
          registry,
          sourcePath: () =>
            options.sourcePath === undefined ? "Plan.md" : options.sourcePath,
          schemasForSource: () => schemas,
          layoutForSource: () => "inline",
          chooseFields: () => undefined,
          reportError,
        }),
      ],
    }),
  });
  return { parent, registry, reportError, store };
}

describe("Gauntlet typed control boundaries", () => {
  it("surfaces invalid and unknown persisted values and preserves unknown multi-enum choices", async () => {
    const schemas: readonly PropertySchema[] = [
      { key: "estimate", label: "Estimate", kind: "number" },
      { key: "done", label: "Done", kind: "boolean", allowUnset: false },
      {
        key: "status",
        label: "Status",
        kind: "enum",
        options: [{ value: "todo", label: "Todo" }],
      },
      {
        key: "owners",
        label: "Owners",
        kind: "multi-enum",
        options: [{ value: "Ada", label: "Ada" }],
      },
    ];
    const { parent, store } = mount(schemas, {
      estimate: "not-a-number",
      done: false,
      status: "legacy",
      owners: ["Ada", "Grace"],
    });
    expect(
      parent.querySelectorAll(".tree-editor-linked-properties__status[title]"),
    ).toHaveLength(3);
    expect(
      parent.querySelector<HTMLOptionElement>('option[data-unknown="true"]')
        ?.value,
    ).toBe("legacy");
    expect(parent.textContent).toContain("Grace (unknown)");

    const done = parent.querySelector<HTMLInputElement>(
      'input[type="checkbox"][aria-label="Done for A"]',
    );
    if (done === null) throw new Error("strict boolean checkbox missing");
    done.click();
    await vi.waitFor(() => expect(store.read("notes/A.md", "done")).toBe(true));

    const owners = parent.querySelectorAll<HTMLInputElement>(
      ".tree-editor-linked-properties__multi-panel input",
    );
    owners[0]?.click();
    expect(store.read("notes/A.md", "owners")).toEqual(["Ada", "Grace"]);
    parent
      .querySelector<HTMLButtonElement>(
        ".tree-editor-linked-properties__multi-actions .mod-cta",
      )
      ?.click();
    await vi.waitFor(() =>
      expect(store.read("notes/A.md", "owners")).toEqual(["Grace"]),
    );
  });
});

describe("Gauntlet write recovery boundaries", () => {
  it("rejects invalid scalar input and exposes a failed write without changing frontmatter", async () => {
    const writer: LinkedPropertyWriter = {
      async write() {
        throw new Error("disk unavailable");
      },
    };
    const { parent, reportError, store } = mount(
      [
        { key: "title", label: "Title", kind: "text" },
        { key: "due", label: "Due", kind: "date", allowUnset: false },
      ],
      { title: "Old", due: "2026-08-13" },
      { writer },
    );
    const due = parent.querySelector<HTMLInputElement>('input[type="date"]');
    if (due === null) throw new Error("date input missing");
    due.value = "";
    due.dispatchEvent(new Event("change", { bubbles: true }));
    expect(store.read("notes/A.md", "due")).toBe("2026-08-13");
    expect(due.validationMessage).not.toBe("");

    const title = parent.querySelector<HTMLInputElement>(
      'input[aria-label="Title for A"]',
    );
    if (title === null) throw new Error("title input missing");
    title.value = "New";
    title.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
    await vi.waitFor(() =>
      expect(reportError).toHaveBeenCalledWith("Error: disk unavailable"),
    );
    await vi.waitFor(() =>
      expect(
        parent.querySelector(".tree-editor-linked-properties__status--error"),
      ).not.toBeNull(),
    );
    expect(store.entries("notes/A.md")).toEqual({
      title: "Old",
      due: "2026-08-13",
    });
  });
});

describe("Gauntlet Markdown and lifecycle boundaries", () => {
  it("excludes tilde-fenced list text, detaches safely, and renders nothing without a source note", () => {
    const { parent, registry } = mount(
      [],
      {},
      { doc: "~~~md\n- [[A]]\n~~~~\n- [[A]]" },
    );
    expect(
      parent.querySelectorAll(".tree-editor-linked-properties"),
    ).toHaveLength(1);
    registry.refreshAll();
    registry.refreshSource("Plan.md");
    registry.refreshRenamed("Plan.md", "Renamed.md");
    expect(
      parent.querySelectorAll(".tree-editor-linked-properties"),
    ).toHaveLength(1);

    view?.destroy();
    view = undefined;
    registry.refreshAll();

    const unavailable = mount([], {}, { sourcePath: null });
    expect(
      unavailable.parent.querySelector(".tree-editor-linked-properties"),
    ).toBeNull();
  });
});
