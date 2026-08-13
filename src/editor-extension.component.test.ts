// @vitest-environment jsdom

import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LinkResolver, PropertySchema } from "./contracts.ts";
import {
  createLinkedPropertiesExtension,
  LinkedPropertiesViewRegistry,
} from "./editor-extension.ts";
import { MemoryLinkedPropertyStore } from "./memory-store.ts";
import { PropertyMutationCoordinator } from "./mutation-controller.ts";

let view: EditorView | undefined;

afterEach(() => {
  view?.destroy();
  document.body.replaceChildren();
});

function mount(
  schemas: readonly PropertySchema[],
  seed: Record<string, unknown>,
  layout: "inline" | "table" = "inline",
  doc = "- [[A]]\nparagraph",
  materialize?: (
    targetPath: string,
    schema: PropertySchema,
    value: string | number | boolean | readonly string[] | undefined,
  ) => void,
) {
  const registry = new LinkedPropertiesViewRegistry();
  const store = new MemoryLinkedPropertyStore({ "notes/A.md": seed });
  const resolver: LinkResolver = {
    resolve(linkPath) {
      return linkPath === "A" ? { path: "notes/A.md", name: "A" } : null;
    },
  };
  const mutations = new PropertyMutationCoordinator({
    reader: store,
    writer: store,
    onStateChanged: (targetPath) => registry.refreshTarget(targetPath),
  });
  const chooseFields = vi.fn();
  const reportError = vi.fn();
  const schemasForSource = vi.fn(
    (_sourcePath: string, _targetPaths: ReadonlySet<string>) => schemas,
  );
  const parent = document.body.appendChild(document.createElement("div"));
  view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        createLinkedPropertiesExtension({
          resolver,
          reader: store,
          mutations,
          registry,
          sourcePath: () => "Plan.md",
          schemasForSource,
          valuesForTarget: (targetPath) => store.entries(targetPath),
          materialize,
          layoutForSource: () => layout,
          chooseFields,
          reportError,
        }),
      ],
    }),
  });
  return {
    parent,
    registry,
    store,
    mutations,
    chooseFields,
    reportError,
    schemasForSource,
  };
}

describe("linked properties editor lifecycle", () => {
  it("mounts controls, follows row edits, and refreshes only registered targets", () => {
    const schemas: readonly PropertySchema[] = [
      { key: "status", label: "Status", kind: "text", allowUnset: true },
    ];
    const { parent, registry, store, schemasForSource } = mount(schemas, {
      status: "todo",
    });
    expect(schemasForSource).toHaveBeenCalledWith(
      "Plan.md",
      new Set(["notes/A.md"]),
    );
    const widget = () =>
      parent.querySelector<HTMLElement>(".tree-editor-linked-properties");
    expect(widget()?.contentEditable).toBe("false");
    expect(parent.querySelector<HTMLInputElement>("input")?.value).toBe("todo");

    store.set("notes/A.md", "status", "done");
    registry.refreshTarget("notes/Unrelated.md");
    expect(parent.querySelector<HTMLInputElement>("input")?.value).toBe("todo");
    registry.refreshTarget("notes/A.md");
    expect(parent.querySelector<HTMLInputElement>("input")?.value).toBe("done");

    view?.dispatch({ changes: { from: 0, to: 8, insert: "paragraph" } });
    expect(widget()).toBeNull();
  });
});

describe("linked properties editor controls", () => {
  it("renders and commits scalar control kinds", async () => {
    const schemas: readonly PropertySchema[] = [
      { key: "title", label: "Title", kind: "text" },
      { key: "estimate", label: "Estimate", kind: "number" },
      { key: "done", label: "Done", kind: "boolean" },
      { key: "due", label: "Due", kind: "date" },
    ];
    const { parent, store } = mount(schemas, {
      title: "Old",
      estimate: 1,
      done: false,
      due: "2026-08-13",
    });
    const controls = parent.querySelectorAll<
      HTMLInputElement | HTMLSelectElement
    >(".tree-editor-linked-properties__control");
    expect(controls).toHaveLength(4);

    const title = controls[0] as HTMLInputElement;
    title.value = "New";
    title.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() =>
      expect(store.read("notes/A.md", "title")).toBe("New"),
    );

    const estimate = parent.querySelector<HTMLInputElement>(
      'input[type="number"]',
    );
    if (estimate === null) throw new Error("number input missing");
    estimate.value = "2.5";
    estimate.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() =>
      expect(store.read("notes/A.md", "estimate")).toBe(2.5),
    );

    const done = [...parent.querySelectorAll<HTMLSelectElement>("select")].find(
      (select) => select.getAttribute("aria-label") === "Done for A",
    );
    if (done === undefined) throw new Error("boolean select missing");
    done.value = "true";
    done.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(store.read("notes/A.md", "done")).toBe(true));
  });
});

describe("linked properties enumerated controls", () => {
  it("commits enum and multi-enum choices immediately", async () => {
    const schemas: readonly PropertySchema[] = [
      {
        key: "status",
        label: "Status",
        kind: "enum",
        options: [
          { value: "todo", label: "Todo" },
          { value: "done", label: "Done" },
        ],
      },
      {
        key: "owners",
        label: "Owners",
        kind: "multi-enum",
        options: [
          { value: "Ada", label: "Ada" },
          { value: "Linus", label: "Linus" },
          { value: "Grace", label: "Grace" },
        ],
      },
    ];
    const { parent, store } = mount(schemas, {
      status: "todo",
      owners: ["Ada"],
    });
    const status = [
      ...parent.querySelectorAll<HTMLSelectElement>("select"),
    ].find((select) => select.getAttribute("aria-label") === "Status for A");
    if (status === undefined) throw new Error("enum select missing");
    status.focus();
    status.value = "done";
    status.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() =>
      expect(store.read("notes/A.md", "status")).toBe("done"),
    );
    await vi.waitFor(() =>
      expect(document.activeElement?.getAttribute("aria-label")).toBe(
        "Status for A",
      ),
    );

    const ownerChecks = parent.querySelectorAll<HTMLInputElement>(
      ".tree-editor-linked-properties__multi-panel input",
    );
    expect(
      parent
        .querySelector(".tree-editor-linked-properties__multi-panel")
        ?.matches(":popover-open"),
    ).toBe(false);
    ownerChecks[1]!.click();
    await vi.waitFor(() =>
      expect(store.read("notes/A.md", "owners")).toEqual(["Ada", "Linus"]),
    );
    expect(
      parent.querySelector(".tree-editor-linked-properties__multi-actions"),
    ).toBeNull();

    parent
      .querySelectorAll<HTMLInputElement>(
        ".tree-editor-linked-properties__multi-panel input",
      )[2]!
      .click();
    parent
      .querySelectorAll<HTMLInputElement>(
        ".tree-editor-linked-properties__multi-panel input",
      )[0]!
      .click();
    await vi.waitFor(() =>
      expect(store.read("notes/A.md", "owners")).toEqual(["Linus", "Grace"]),
    );
  });
});

describe("linked properties field selection and calculations", () => {
  it("keeps a field chooser reachable with no selected properties", () => {
    const { parent, chooseFields } = mount([], {});
    const choose = parent.querySelector<HTMLButtonElement>(
      ".tree-editor-linked-properties__choose",
    );
    expect(choose).not.toBeNull();
    choose?.click();
    expect(chooseFields).toHaveBeenCalledWith("Plan.md");
  });

  it("renders virtual calculations live without persisting them", () => {
    const materialize = vi.fn();
    const { parent, registry, store } = mount(
      [
        {
          key: "labor_cost",
          label: "Labor cost",
          kind: "number",
          calculation: { formula: "round(hours * rate, 2)", mode: "virtual" },
        },
      ],
      { hours: 2.5, rate: 40 },
      "inline",
      "- [[A]]",
      materialize,
    );
    const output = () => parent.querySelector<HTMLOutputElement>("output");
    expect(output()?.value).toBe("100");
    expect(output()?.getAttribute("aria-readonly")).toBe("true");
    expect(
      output()?.closest(".tree-editor-linked-properties__field--calculated"),
    ).not.toBeNull();
    expect(store.read("notes/A.md", "labor_cost")).toBeUndefined();
    expect(materialize).not.toHaveBeenCalled();

    store.set("notes/A.md", "hours", 3);
    registry.refreshTarget("notes/A.md");
    expect(output()?.value).toBe("120");
    expect(store.read("notes/A.md", "labor_cost")).toBeUndefined();
  });
});

describe("linked properties table layout", () => {
  it("requests synchronization only for valid materialized calculation output", () => {
    const materialize = vi.fn();
    const { parent } = mount(
      [
        {
          key: "total",
          label: "Total",
          kind: "number",
          calculation: { formula: "quantity * price", mode: "materialized" },
        },
        {
          key: "broken",
          label: "Broken",
          kind: "number",
          calculation: { formula: "quantity / 0", mode: "materialized" },
        },
      ],
      { quantity: 3, price: 5 },
      "inline",
      "- [[A]]",
      materialize,
    );
    expect(materialize).toHaveBeenCalledTimes(1);
    expect(materialize).toHaveBeenCalledWith(
      "notes/A.md",
      expect.objectContaining({ key: "total" }),
      15,
    );
    const broken = parent.querySelector<HTMLElement>(
      '[aria-label="Broken field"]',
    );
    expect(broken?.title).toBe("Error: Division by zero");
    expect(
      broken?.querySelector<HTMLElement>(
        ".tree-editor-linked-properties__status",
      )?.title,
    ).toBe("Error: Division by zero");
  });
});

describe("linked properties Markdown exclusions", () => {
  it("renders table mode as aligned, synchronized, horizontally scrollable rails", async () => {
    const schemas: readonly PropertySchema[] = [
      { key: "status", label: "Status", kind: "text", allowUnset: true },
      { key: "priority", label: "Priority", kind: "number", allowUnset: true },
    ];
    const { parent, registry, store } = mount(
      schemas,
      { status: "todo", priority: 2 },
      "table",
      "- [[A]]\n- [[A]]",
    );
    const rows = parent.querySelectorAll(
      ".tree-editor-linked-properties-row--table",
    );
    const rails = parent.querySelectorAll<HTMLElement>(
      ".tree-editor-linked-properties--table",
    );
    expect(rows).toHaveLength(2);
    expect(rails).toHaveLength(2);
    expect(rails[0]?.tabIndex).toBe(0);
    expect(
      rails[0]?.querySelector<HTMLElement>(
        ".tree-editor-linked-properties__rail",
      )?.style.gridTemplateColumns,
    ).toBe("minmax(8rem, 1fr) 11rem 11rem 4.5rem");

    rails[0]!.scrollLeft = 96;
    rails[0]!.dispatchEvent(new Event("scroll"));
    expect(rails[1]!.scrollLeft).toBe(96);

    store.set("notes/A.md", "status", "done");
    registry.refreshTarget("notes/A.md");
    rails[0]!.scrollLeft = 0;
    rails[0]!.dispatchEvent(new Event("scroll"));
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
    });
    expect(
      [
        ...parent.querySelectorAll<HTMLElement>(
          ".tree-editor-linked-properties--table",
        ),
      ].map((rail) => rail.scrollLeft),
    ).toEqual([96, 96]);
  });

  it("does not decorate list-looking text in frontmatter or fenced code", () => {
    const registry = new LinkedPropertiesViewRegistry();
    const store = new MemoryLinkedPropertyStore({
      "notes/A.md": { status: "todo" },
    });
    const mutations = new PropertyMutationCoordinator({
      reader: store,
      writer: store,
    });
    const parent = document.body.appendChild(document.createElement("div"));
    const schemasForSource = vi.fn(() => []);
    view = new EditorView({
      parent,
      state: EditorState.create({
        doc: "---\nitems:\n  - [[A]]\n---\n```md\n- [[A]]\n```\n- [[A]]",
        extensions: [
          createLinkedPropertiesExtension({
            resolver: { resolve: () => ({ path: "notes/A.md", name: "A" }) },
            reader: store,
            mutations,
            registry,
            sourcePath: () => "Plan.md",
            schemasForSource,
            valuesForTarget: (targetPath) => store.entries(targetPath),
            layoutForSource: () => "inline",
            chooseFields: () => undefined,
            reportError: () => undefined,
          }),
        ],
      }),
    });
    expect(
      parent.querySelectorAll(".tree-editor-linked-properties"),
    ).toHaveLength(1);
    expect(schemasForSource).toHaveBeenCalledWith(
      "Plan.md",
      new Set(["notes/A.md"]),
    );
  });
});
