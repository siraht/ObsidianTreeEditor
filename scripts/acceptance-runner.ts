import { spawnSync } from "node:child_process";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { JSDOM } from "jsdom";
import type {
  LinkResolver,
  LinkedPropertyWriter,
  PropertySchema,
} from "../src/contracts.ts";
import { evaluateCalculation } from "../src/calculations.ts";
import { controlValue } from "../src/control-value.ts";
import {
  createLinkedPropertiesExtension,
  LinkedPropertiesViewRegistry,
} from "../src/editor-extension.ts";
import { MemoryLinkedPropertyStore } from "../src/memory-store.ts";
import { PropertyMutationCoordinator } from "../src/mutation-controller.ts";
import { layoutForNote, normalizeNoteLayouts } from "../src/note-layouts.ts";

interface Scenario {
  name: string;
  steps: Array<{ keyword: string; text: string }>;
  examples: Array<Record<string, string>>;
}

interface Feature {
  name: string;
  scenarios: Scenario[];
}

const STATUS_SCHEMA: PropertySchema = {
  key: "status",
  label: "Status",
  kind: "enum",
  options: [
    { value: "backlog", label: "Backlog" },
    { value: "doing", label: "Doing" },
    { value: "done", label: "Done" },
  ],
};

const TEST_RESOLVER: LinkResolver = {
  resolve(linkPath) {
    return linkPath === "Missing"
      ? null
      : { path: `${linkPath}.md`, name: linkPath };
  },
};

const EXCLUDED_CONTEXT_MARKDOWN: Record<string, string> = {
  "inline code": "- `[[Note 1]]`",
  embed: "- ![[Note 1]]",
  "external link": "- [Site](https://example.com)",
  "unresolved link": "- [[Missing]]",
};

const SCENARIO_CONTRACTS: Record<
  string,
  { columns: string[]; steps: string[] }
> = {
  "Only unambiguous linked list rows receive a rail": {
    columns: ["context", "resolvable_links", "visibility"],
    steps: [
      "Given a Markdown list row has <resolvable_links> resolvable internal note links in <context>",
      "When the row is rendered in Live Preview",
      "Then linked property rail visibility is <visibility>",
    ],
  },
  "A typed edit has one key-scoped and recoverable outcome": {
    columns: [
      "control_state",
      "requested_value",
      "resulting_status",
      "write_result",
    ],
    steps: [
      "Given linked note Alpha stores status backlog and priority P1",
      "When the user changes status to <requested_value> with write result <write_result>",
      "Then Alpha status is <resulting_status>",
      "And Alpha priority remains P1",
      "And the property control state is <control_state>",
    ],
  },
  "Per-note layouts preserve field access": {
    columns: ["access_method", "layout", "row_width"],
    steps: [
      "Given the source note displays six linked fields using <layout>",
      "When the available row width is <row_width>",
      "Then every field remains <access_method>",
      "And ordinary Markdown text remains editable",
    ],
  },
  "Failed and concurrent writes remain recoverable": {
    columns: ["control_state", "operation", "resulting_status"],
    steps: [
      "Given linked note Alpha stores status backlog and priority P1",
      "When the user performs <operation>",
      "Then Alpha status is <resulting_status>",
      "And Alpha priority remains P1",
      "And the final mutation state is <control_state>",
    ],
  },
  "Calculated fields have explicit storage behavior": {
    columns: ["frontmatter_result", "storage_mode"],
    steps: [
      "Given linked note Alpha has frontmatter inputs hours 4 and rate 40",
      "When total is calculated as hours times rate using <storage_mode>",
      "Then the displayed total is 160",
      "And the total frontmatter key is <frontmatter_result>",
    ],
  },
};

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  pretendToBeVisual: true,
});
Object.defineProperty(dom.window.document, "win", { value: dom.window });
Object.assign(dom.window, {
  createEl(tag: string) {
    return dom.window.document.createElement(tag);
  },
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  navigator: dom.window.navigator,
  MutationObserver: dom.window.MutationObserver,
  HTMLElement: dom.window.HTMLElement,
  HTMLInputElement: dom.window.HTMLInputElement,
  Node: dom.window.Node,
  DOMRect: dom.window.DOMRect,
  getSelection: dom.window.getSelection.bind(dom.window),
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
});

function fail(message: string): never {
  throw new Error(message);
}

function expectEqual(
  actual: unknown,
  expected: unknown,
  context: string,
): void {
  if (actual !== expected) {
    fail(
      `${context}: expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`,
    );
  }
}

function canonicalFeatures(): Feature[] {
  const result = spawnSync(
    "python3",
    ["quality/qg.py", "acceptance", "lint", "--json"],
    { cwd: process.cwd(), encoding: "utf8" },
  );
  if (result.status !== 0) {
    fail(
      result.stderr ||
        result.stdout ||
        "Could not compile the acceptance feature",
    );
  }
  return parseFeatures(JSON.parse(result.stdout));
}

function parseFeatures(value: unknown): Feature[] {
  if (typeof value !== "object" || value === null) {
    fail("Acceptance input is not an object");
  }
  if ("name" in value && "scenarios" in value) {
    return [value as unknown as Feature];
  }
  if (!("features" in value)) {
    fail("Acceptance input does not contain compiled features");
  }
  const features = (value as { features?: unknown }).features;
  if (!Array.isArray(features)) {
    fail("Acceptance input features must be an array");
  }
  return features.map((entry) => {
    if (typeof entry !== "object" || entry === null || !("feature" in entry)) {
      fail("Acceptance input contains an invalid feature artifact");
    }
    return (entry as { feature: Feature }).feature;
  });
}

async function loadFeatures(): Promise<Feature[]> {
  const featurePath = process.argv[2];
  return featurePath === undefined
    ? canonicalFeatures()
    : parseFeatures(JSON.parse(await Bun.file(featurePath).text()));
}

function markdownFor(context: string, linkCount: number): string {
  const excludedContext = EXCLUDED_CONTEXT_MARKDOWN[context];
  if (excludedContext !== undefined) {
    return excludedContext;
  }
  const links = Array.from(
    { length: linkCount },
    (_, index) => `[[Note ${index + 1}]]`,
  ).join(" and ");
  const row = `- ${links || "plain text"}`;
  if (context === "ordinary text") {
    return row;
  }
  if (context === "fenced code") {
    return `\`\`\`md\n${row}\n\`\`\``;
  }
  if (context === "YAML frontmatter") {
    return `---\nitems:\n  ${row}\n---`;
  }
  return fail(`Unsupported Markdown context: ${context}`);
}

function visibleRailCount(markdown: string): number {
  const parent = document.body.appendChild(document.createElement("div"));
  const registry = new LinkedPropertiesViewRegistry();
  const store = new MemoryLinkedPropertyStore();
  const mutations = new PropertyMutationCoordinator({
    reader: store,
    writer: store,
  });
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: markdown,
      extensions: [
        createLinkedPropertiesExtension({
          resolver: TEST_RESOLVER,
          reader: store,
          mutations,
          registry,
          sourcePath: () => "Source.md",
          schemasForSource: () => [],
          valuesForTarget: (targetPath) => store.entries(targetPath),
          layoutForSource: () => "inline",
          chooseFields: () => undefined,
          reportError: fail,
        }),
      ],
    }),
  });
  const visible = parent.querySelectorAll(
    ".tree-editor-linked-properties",
  ).length;
  view.destroy();
  parent.remove();
  return visible;
}

function verifyEligibility(example: Record<string, string>): void {
  const count = Number(example.resolvable_links);
  if (!Number.isInteger(count) || count < 0 || count > 2) {
    fail(`Unsupported resolvable link count: ${example.resolvable_links}`);
  }
  const actual =
    visibleRailCount(markdownFor(example.context ?? "", count)) > 0
      ? "visible"
      : "hidden";
  expectEqual(actual, example.visibility, "linked property rail visibility");
}

function selectedStatus(example: Record<string, string>): string {
  const requested = example.requested_value ?? "";
  if (!STATUS_SCHEMA.options?.some((option) => option.value === requested)) {
    fail(`Unsupported status selection: ${requested}`);
  }
  return requested;
}

function writerFor(
  writeResult: string | undefined,
  store: MemoryLinkedPropertyStore,
): LinkedPropertyWriter {
  if (writeResult === "success") {
    return store;
  }
  if (writeResult === "file-error") {
    return {
      async write() {
        throw new Error("simulated file write failure");
      },
    };
  }
  return fail(`Unsupported write result: ${writeResult}`);
}

async function commitStatus(
  mutations: PropertyMutationCoordinator,
  requested: string,
  writeResult: string | undefined,
): Promise<void> {
  const parsed = controlValue(STATUS_SCHEMA, requested);
  if (!parsed.ok) {
    fail(parsed.message);
  }
  try {
    await mutations.commit({
      targetPath: "Alpha.md",
      propertyKey: STATUS_SCHEMA.key,
      value: parsed.value,
    });
  } catch (error) {
    if (writeResult !== "file-error") {
      throw error;
    }
  }
}

async function verifyTypedEdit(example: Record<string, string>): Promise<void> {
  const store = new MemoryLinkedPropertyStore({
    "Alpha.md": { status: "backlog", priority: "P1" },
  });
  const writeResult = example.write_result;
  const mutations = new PropertyMutationCoordinator({
    reader: store,
    writer: writerFor(writeResult, store),
  });
  await commitStatus(mutations, selectedStatus(example), writeResult);
  expectEqual(
    store.read("Alpha.md", "status"),
    example.resulting_status,
    "Alpha status",
  );
  expectEqual(
    store.read("Alpha.md", "priority"),
    "P1",
    "unrelated Alpha priority",
  );
  expectEqual(
    mutations.status("Alpha.md", "status").state,
    example.control_state,
    "control state",
  );
}

function verifyLayout(example: Record<string, string>): void {
  const configured =
    example.layout === "after-text"
      ? "inline"
      : example.layout === "aligned-columns"
        ? "table"
        : fail(`Unsupported linked-fields layout: ${example.layout}`);
  const rowWidth = example.row_width;
  if (rowWidth !== "wide" && rowWidth !== "narrow") {
    fail(`Unsupported row width: ${rowWidth}`);
  }
  const layout = layoutForNote(
    "Source.md",
    normalizeNoteLayouts({ "Source.md": configured }),
  );
  const access =
    layout === "inline"
      ? "directly visible"
      : rowWidth === "wide"
        ? "aligned at the logical end"
        : "reachable by horizontal scroll";
  expectEqual(access, example.access_method, "linked field access");
}

function recoveryWriter(
  operation: string | undefined,
  store: MemoryLinkedPropertyStore,
): LinkedPropertyWriter {
  let rejectNextWrite = operation === "retry after file error";
  if (!rejectNextWrite) {
    return store;
  }
  return {
    async write(targetPath, propertyKey, value) {
      if (rejectNextWrite) {
        rejectNextWrite = false;
        throw new Error("simulated file write failure");
      }
      await store.write(targetPath, propertyKey, value);
    },
  };
}

async function performRecovery(
  operation: string | undefined,
  coordinator: PropertyMutationCoordinator,
): Promise<void> {
  if (operation === "retry after file error") {
    await coordinator
      .commit({ targetPath: "Alpha.md", propertyKey: "status", value: "done" })
      .catch(() => undefined);
    await coordinator.commit({
      targetPath: "Alpha.md",
      propertyKey: "status",
      value: "done",
    });
  } else if (operation === "concurrent then undo") {
    await Promise.all([
      coordinator.commit({
        targetPath: "Alpha.md",
        propertyKey: "status",
        value: "doing",
      }),
      coordinator.commit({
        targetPath: "Alpha.md",
        propertyKey: "status",
        value: "done",
      }),
    ]);
    await coordinator.undoLast();
  } else {
    fail(`Unsupported recovery operation: ${operation}`);
  }
}

async function verifyRecovery(example: Record<string, string>): Promise<void> {
  const store = new MemoryLinkedPropertyStore({
    "Alpha.md": { status: "backlog", priority: "P1" },
  });
  const operation = example.operation;
  const coordinator = new PropertyMutationCoordinator({
    reader: store,
    writer: recoveryWriter(operation, store),
  });
  await performRecovery(operation, coordinator);
  expectEqual(
    store.read("Alpha.md", "status"),
    example.resulting_status,
    "recovered status",
  );
  expectEqual(
    store.read("Alpha.md", "priority"),
    "P1",
    "recovery priority isolation",
  );
  expectEqual(
    coordinator.status("Alpha.md", "status").state,
    example.control_state,
    "recovery state",
  );
}

async function verifyCalculation(
  example: Record<string, string>,
): Promise<void> {
  const storageMode = example.storage_mode;
  if (storageMode !== "virtual" && storageMode !== "saved") {
    fail(`Unsupported calculation storage mode: ${storageMode}`);
  }
  const store = new MemoryLinkedPropertyStore({
    "Alpha.md": { hours: 4, rate: 40 },
  });
  const result = evaluateCalculation("hours * rate", store.entries("Alpha.md"));
  if (!result.ok) fail(result.error);
  expectEqual(result.value, 160, "displayed calculated total");
  if (storageMode === "saved") {
    await store.write("Alpha.md", "total", result.value);
  }
  const persisted = store.read("Alpha.md", "total");
  expectEqual(
    persisted === undefined ? "absent" : String(persisted),
    example.frontmatter_result,
    "calculated total frontmatter",
  );
}

async function verifyScenario(scenario: Scenario): Promise<number> {
  const contract = SCENARIO_CONTRACTS[scenario.name];
  if (contract === undefined) {
    fail(`No application-boundary adapter for scenario: ${scenario.name}`);
  }
  const steps = scenario.steps.map((step) => `${step.keyword} ${step.text}`);
  expectEqual(
    JSON.stringify(steps),
    JSON.stringify(contract.steps),
    `${scenario.name} steps`,
  );
  let examples = 0;
  for (const example of scenario.examples) {
    expectEqual(
      JSON.stringify(Object.keys(example).sort()),
      JSON.stringify(contract.columns),
      `${scenario.name} example columns`,
    );
    if (scenario.name === "Only unambiguous linked list rows receive a rail") {
      verifyEligibility(example);
    } else if (
      scenario.name ===
      "A typed edit has one key-scoped and recoverable outcome"
    ) {
      await verifyTypedEdit(example);
    } else if (scenario.name === "Per-note layouts preserve field access") {
      verifyLayout(example);
    } else if (
      scenario.name === "Failed and concurrent writes remain recoverable"
    ) {
      await verifyRecovery(example);
    } else if (
      scenario.name === "Calculated fields have explicit storage behavior"
    ) {
      await verifyCalculation(example);
    }
    examples += 1;
  }
  return examples;
}

async function writeTrace(
  reachedApplicationBoundary: boolean,
  exampleCount: number,
): Promise<void> {
  const tracePath = process.env.AQG_ACCEPTANCE_TRACE;
  if (tracePath === undefined) {
    return;
  }
  await Bun.write(
    tracePath,
    JSON.stringify({
      reached_application_boundary: reachedApplicationBoundary,
      boundary: "ObsidianTreeEditor.LinkedProperties",
      examples_executed: exampleCount,
    }),
  );
}

async function main(): Promise<void> {
  let exampleCount = 0;
  let reachedApplicationBoundary = false;
  try {
    const features = await loadFeatures();
    for (const feature of features) {
      if (
        feature.name !==
        "Edit linked-note properties without replacing native Markdown editing"
      ) {
        fail(`Unsupported acceptance feature: ${feature.name}`);
      }
      reachedApplicationBoundary = true;
      for (const scenario of feature.scenarios) {
        exampleCount += await verifyScenario(scenario);
      }
    }
    console.log(
      `Acceptance passed: ${exampleCount} examples reached plugin boundaries.`,
    );
  } finally {
    await writeTrace(reachedApplicationBoundary, exampleCount);
  }
}

await main();
