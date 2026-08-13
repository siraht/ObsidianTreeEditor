import { createHash } from "node:crypto";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { dump, load } from "js-yaml";
import {
  configurationToDocument,
  createPublication,
  outlineDocumentFromGraph,
  profileTasks,
  sourceChecksum,
  taskFrontmatter,
  taskPath,
  verifyRoundTrip,
  type OpsSyncManifest,
  type OutlineDocumentSource,
} from "../src/ops-sync.ts";
import { buildTaskGraph, type NoteRecord } from "../src/task-graph.ts";
import { THIRD_SPACE_PROFILES } from "../src/third-space-profiles.ts";

interface ParsedArguments {
  command: "pull" | "verify" | "preview" | "publish";
  vault: string;
  source?: string;
  apply: boolean;
  publish: boolean;
  output?: string;
  actor: string;
}

function argumentsFrom(argv: string[]): ParsedArguments {
  const command = argv[0];
  if (!["pull", "verify", "preview", "publish"].includes(command ?? "")) usage();
  const value = (flag: string): string | undefined => {
    const index = argv.indexOf(flag);
    return index < 0 ? undefined : argv[index + 1];
  };
  return {
    command: command as ParsedArguments["command"],
    vault: resolve(value("--vault") ?? "examples/third-space-ops-vault"),
    ...(value("--source") ? { source: resolve(value("--source")!) } : {}),
    apply: argv.includes("--apply"),
    publish: argv.includes("--publish"),
    ...(value("--output") ? { output: resolve(value("--output")!) } : {}),
    actor: value("--actor") ?? "staff.owner",
  };
}

function usage(): never {
  throw new Error(
    "Usage: sync-third-space-vault.ts pull|verify|preview|publish --vault <path> " +
      "[--source <Tree state or Ops JSON>] [--apply] [--publish] [--output <path>] [--actor <id>]",
  );
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

function stableJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

async function atomicWrite(path: string, contents: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.tmp-${process.pid}`;
  await writeFile(temporary, contents, "utf8");
  await rename(temporary, path);
}

function frontmatterDocument(frontmatter: Record<string, unknown>, body: string): string {
  return `---\n${dump(frontmatter, { noRefs: true, lineWidth: 120, noCompatMode: true })}---\n${body.trimStart()}`;
}

function splitMarkdown(source: string): { frontmatter: Record<string, unknown>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/u.exec(source);
  if (match === null) return { frontmatter: {}, body: source };
  const parsed = load(match[1] ?? "");
  return {
    frontmatter:
      typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {},
    body: source.slice(match[0].length),
  };
}

function markdownLink(path: string, label: string): string {
  return `[[${path.replace(/\.md$/u, "")}|${label.replaceAll("|", "—")}]]`;
}

function taskBody(node: OutlineDocumentSource["nodes"][number], paths: Map<string, string>): string {
  const parent = node.parentId === null ? null : paths.get(node.parentId);
  const fields = node.fields;
  return `# ${node.title}\n\n` +
    `> [!info] Third Space Ops task\n` +
    `> Stable identity: \`${node.id}\`. Operational fields live in frontmatter and are guarded by the vault sync preview.\n\n` +
    `## Context\n\n` +
    `- Category: ${String(fields.category ?? "Unclassified")}\n` +
    `- Action: ${String(fields.actionKind ?? "Unspecified")}\n` +
    `- Canonical target${Array.isArray(fields.targetIds) && fields.targetIds.length === 1 ? "" : "s"}: ${
      Array.isArray(fields.targetIds) && fields.targetIds.length ? fields.targetIds.map((id) => `\`${id}\``).join(", ") : "None recorded"
    }\n` +
    `${parent === null ? "" : `- Parent: ${markdownLink(parent, node.parentId!)}\n`}` +
    `${String(fields.managerNotes ?? "").trim() ? `\n## Manager notes\n\n${String(fields.managerNotes).trim()}\n` : ""}`;
}

function checklistBody(
  profile: (typeof THIRD_SPACE_PROFILES)[number],
  document: OutlineDocumentSource,
  paths: Map<string, string>,
): string {
  const tasks = profileTasks(document, profile.key);
  const included = new Set(tasks.map((node) => node.id));
  const byId = new Map(document.nodes.map((node) => [node.id, node]));
  const depth = (node: OutlineDocumentSource["nodes"][number]): number => {
    let level = 0;
    let parent = node.parentId;
    const visited = new Set<string>();
    while (parent !== null && included.has(parent) && !visited.has(parent)) {
      visited.add(parent);
      level += 1;
      parent = byId.get(parent)?.parentId ?? null;
    }
    return level;
  };
  const handsOn = tasks.reduce(
    (total, task) => total + (typeof task.fields.estimatedMinutes === "number" ? task.fields.estimatedMinutes : 0),
    0,
  );
  const maxElapsed = tasks.reduce(
    (maximum, task) => Math.max(maximum, typeof task.fields.elapsedMinutes === "number" ? task.fields.elapsedMinutes : 0),
    0,
  );
  const rows = tasks.map((task) => `${"  ".repeat(depth(task))}- ${markdownLink(paths.get(task.id)!, task.title)}`);
  return `# ${profile.label}\n\n` +
    `> [!summary] Checklist projection\n` +
    `> ${tasks.length} task rows · ${handsOn} hands-on minutes · at least ${Math.max(handsOn, maxElapsed)} elapsed minutes.\n\n` +
    `Click **Fields** beside any row to choose the operational properties displayed in the Markdown editor.\n\n` +
    `## Tasks\n\n${rows.length ? rows.join("\n") : "_No tasks are currently assigned._"}\n`;
}

function indexBody(document: OutlineDocumentSource, paths: Map<string, string>): string {
  const categories = new Map<string, OutlineDocumentSource["nodes"]>();
  for (const node of document.nodes) {
    const category = String(node.fields.category ?? "Unclassified");
    const rows = categories.get(category) ?? [];
    rows.push(node);
    categories.set(category, rows);
  }
  const categorySections = [...categories.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([category, nodes]) => `## ${category}\n\n${nodes.map((node) => `- ${markdownLink(paths.get(node.id)!, node.title)}`).join("\n")}`)
    .join("\n\n");
  return `# Third Space Operations\n\n` +
    `This vault is the complete Markdown working projection of Third Space Ops. Open the **Task Canvas** from the ribbon or command palette for dependency, hierarchy, timeline, and manual layouts.\n\n` +
    `- Tasks and subtasks: ${document.nodes.length}\n` +
    `- Checklist profiles: ${THIRD_SPACE_PROFILES.length}\n` +
    `- Source schema: ${document.schemaId}\n\n` +
    `## Checklists\n\n${THIRD_SPACE_PROFILES.map((profile) => `- ${markdownLink(profile.path, profile.label)}`).join("\n")}\n\n` +
    categorySections + "\n";
}

function profileFrontmatter(profile: (typeof THIRD_SPACE_PROFILES)[number], taskCount: number): Record<string, unknown> {
  return {
    third_space_type: "third-space-checklist",
    profile_key: profile.key,
    label: profile.label,
    short_label: profile.shortLabel,
    family: profile.family,
    days: [...profile.days],
    inherits_from: profile.inheritsFrom,
    configuration_only: profile.configurationOnly,
    task_count: taskCount,
  };
}

async function loadSource(path: string): Promise<{ document: OutlineDocumentSource; manifest: OpsSyncManifest }> {
  const source = JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
  if (Array.isArray(source.drafts) && source.drafts.length > 0) {
    const draft = source.drafts[0] as Record<string, unknown>;
    const document = draft.document as OutlineDocumentSource;
    const audit = Array.isArray(source.audit) ? [...source.audit].reverse() : [];
    const sync = audit.find(
      (entry) => typeof entry === "object" && entry !== null && (entry as Record<string, unknown>).commandType === "platform.configuration.sync",
    ) as Record<string, unknown> | undefined;
    const match = String(sync?.commandId ?? "").match(/^platform-sync:(\d+):/u);
    const opsRevision = Number(match?.[1] ?? document.baseRevision);
    return {
      document,
      manifest: {
        formatVersion: 1,
        sourceSystem: "third-space-ops",
        opsSchemaVersion: Number(document.schemaId.match(/v(\d+)/u)?.[1] ?? 11),
        opsRevision,
        treeDraftId: String(draft.id ?? "") || null,
        treeDraftRevision: document.draftRevision,
        sourceChecksum: sourceChecksum(document),
        pulledAt: String(sync?.occurredAt ?? new Date().toISOString()),
        taskCount: document.nodes.length,
        profileCount: THIRD_SPACE_PROFILES.length,
      },
    };
  }
  const configuration = (source.checklistConfiguration ?? source) as Record<string, unknown>;
  const document = configurationToDocument({
    schemaVersion: Number(configuration.schemaVersion),
    revision: Number(configuration.revision),
    rows: configuration.rows as Record<string, unknown>[],
    occurrenceSchedules: configuration.occurrenceSchedules as Record<string, unknown>[],
  });
  return {
    document,
    manifest: {
      formatVersion: 1,
      sourceSystem: "third-space-ops",
      opsSchemaVersion: Number(configuration.schemaVersion),
      opsRevision: Number(configuration.revision),
      treeDraftId: null,
      treeDraftRevision: 0,
      sourceChecksum: sourceChecksum(document),
      pulledAt: new Date().toISOString(),
      taskCount: document.nodes.length,
      profileCount: THIRD_SPACE_PROFILES.length,
    },
  };
}

async function loadVault(vault: string): Promise<{
  manifest: OpsSyncManifest;
  base: OutlineDocumentSource;
  notes: NoteRecord[];
}> {
  const manifest = JSON.parse(await readFile(join(vault, ".third-space/manifest.json"), "utf8")) as OpsSyncManifest;
  const base = JSON.parse(await readFile(join(vault, ".third-space/base-document.json"), "utf8")) as OutlineDocumentSource;
  const paths: string[] = [];
  const visit = async (directory: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name === "Attachments") continue;
      const absolute = join(directory, entry.name);
      if (entry.isDirectory()) await visit(absolute);
      else if (entry.isFile() && entry.name.endsWith(".md")) paths.push(relative(vault, absolute));
    }
  };
  await visit(vault);
  const notes: NoteRecord[] = [];
  for (const path of paths) {
    const absolute = join(vault, path);
    if (!(await exists(absolute))) continue;
    const parsed = splitMarkdown(await readFile(absolute, "utf8"));
    notes.push({ path, frontmatter: parsed.frontmatter });
  }
  return { manifest, base, notes };
}

function compareVault(base: OutlineDocumentSource, notes: readonly NoteRecord[]): {
  graph: ReturnType<typeof buildTaskGraph>;
  document: OutlineDocumentSource;
  changes: string[];
} {
  const graph = buildTaskGraph(notes);
  const document = outlineDocumentFromGraph(graph, base);
  const before = new Map(base.nodes.map((node) => [node.id, JSON.stringify(node)]));
  const after = new Map(document.nodes.map((node) => [node.id, JSON.stringify(node)]));
  const changes = [
    ...document.nodes.filter((node) => !before.has(node.id)).map((node) => `add ${node.id}`),
    ...base.nodes.filter((node) => !after.has(node.id)).map((node) => `remove ${node.id}`),
    ...document.nodes.filter((node) => before.has(node.id) && before.get(node.id) !== JSON.stringify(node)).map((node) => `change ${node.id}`),
  ];
  return { graph, document, changes };
}

async function pull(args: ParsedArguments): Promise<void> {
  if (args.source === undefined) throw new Error("pull requires --source <Tree state or Ops source JSON>.");
  const { document, manifest } = await loadSource(args.source);
  const roundTripIssues = verifyRoundTrip(document, manifest);
  if (roundTripIssues.length) throw new Error(`Source cannot round trip:\n${roundTripIssues.join("\n")}`);
  if (await exists(join(args.vault, ".third-space/manifest.json"))) {
    const current = await loadVault(args.vault);
    const comparison = compareVault(current.base, current.notes);
    if (comparison.graph.issues.length || comparison.changes.length) {
      throw new Error(
        `Vault has local edits or validation issues; preview and publish or revert them before pull.\n${[
          ...comparison.graph.issues.map((issue) => issue.message),
          ...comparison.changes,
        ].join("\n")}`,
      );
    }
  }
  console.log(`Pull preview: ${document.nodes.length} tasks, ${THIRD_SPACE_PROFILES.length} profiles, Ops revision ${manifest.opsRevision}.`);
  if (!args.apply) {
    console.log("Dry run only. Re-run with --apply to write the vault.");
    return;
  }
  const paths = new Map(document.nodes.map((node) => [node.id, taskPath(node)]));
  for (const node of document.nodes) {
    const path = join(args.vault, paths.get(node.id)!);
    const existing = (await exists(path)) ? splitMarkdown(await readFile(path, "utf8")).body : taskBody(node, paths);
    await atomicWrite(path, frontmatterDocument(taskFrontmatter(node, manifest), existing));
  }
  for (const profile of THIRD_SPACE_PROFILES) {
    const tasks = profileTasks(document, profile.key);
    await atomicWrite(
      join(args.vault, profile.path),
      frontmatterDocument(profileFrontmatter(profile, tasks.length), checklistBody(profile, document, paths)),
    );
  }
  await atomicWrite(join(args.vault, "Third Space Operations.md"), indexBody(document, paths));
  await atomicWrite(join(args.vault, ".third-space/base-document.json"), stableJson(document));
  await atomicWrite(join(args.vault, ".third-space/manifest.json"), stableJson(manifest));
  await atomicWrite(
    join(args.vault, ".obsidian/community-plugins.json"),
    stableJson(["tree-editor-linked-properties"]),
  );
  await atomicWrite(
    join(args.vault, ".obsidian/app.json"),
    stableJson({ alwaysUpdateLinks: true, showUnsupportedFiles: true, attachmentFolderPath: "Attachments" }),
  );
  console.log(`Applied ${document.nodes.length} task notes and ${THIRD_SPACE_PROFILES.length} checklist notes to ${args.vault}.`);
}

async function verify(args: ParsedArguments): Promise<void> {
  const current = await loadVault(args.vault);
  const comparison = compareVault(current.base, current.notes);
  const presentIds = new Set(comparison.graph.nodes.map((node) => node.id));
  const missing = current.base.nodes.filter((node) => !presentIds.has(node.id));
  const roundTrip = verifyRoundTrip(current.base, current.manifest);
  const issues = [
    ...comparison.graph.issues.map((issue) => issue.message),
    ...roundTrip,
    ...(missing.length === 0 ? [] : [`${missing.length} task notes are missing: ${missing.map((node) => node.id).join(", ")}.`]),
  ];
  console.log(
    JSON.stringify(
      {
        vault: args.vault,
        tasks: comparison.graph.nodes.length,
        profiles: comparison.graph.profiles.length,
        edges: comparison.graph.edges.length,
        localChanges: comparison.changes.length,
        issueCount: issues.length,
        issues,
      },
      null,
      2,
    ),
  );
  if (issues.length) process.exitCode = 1;
}

async function preview(args: ParsedArguments): Promise<ReturnType<typeof createPublication>> {
  const current = await loadVault(args.vault);
  const comparison = compareVault(current.base, current.notes);
  if (comparison.graph.issues.length) {
    throw new Error(`Vault validation failed:\n${comparison.graph.issues.map((issue) => issue.message).join("\n")}`);
  }
  const publication = createPublication(comparison.document, current.manifest, args.actor);
  const report = {
    baseOpsRevision: current.manifest.opsRevision,
    sourceChecksum: publication.sourceChecksum,
    taskCount: publication.rows.length,
    scheduleCount: publication.occurrenceSchedules.length,
    changeCount: comparison.changes.length,
    changes: comparison.changes,
  };
  console.log(JSON.stringify(report, null, 2));
  if (args.output !== undefined) await atomicWrite(args.output, stableJson(publication));
  return publication;
}

async function publish(args: ParsedArguments): Promise<void> {
  const publication = await preview(args);
  const url = process.env.THIRD_SPACE_OPS_URL;
  const token = process.env.THIRD_SPACE_OPS_TOKEN;
  if (!url || !token) throw new Error("Set THIRD_SPACE_OPS_URL and THIRD_SPACE_OPS_TOKEN.");
  const headers = { "Content-Type": "application/json", "X-Tree-Editor-Publication-Token": token };
  const sourceResponse = await fetch(`${url.replace(/\/$/u, "")}/api/ops/checklist-configuration/tree-editor/source`, { headers });
  if (!sourceResponse.ok) throw new Error(`Could not read live Ops source: HTTP ${sourceResponse.status}.`);
  const live = (await sourceResponse.json()) as { checklistConfiguration?: { revision?: number } };
  const liveRevision = Number(live.checklistConfiguration?.revision);
  if (liveRevision !== publication.expectedOpsRevision) {
    throw new Error(`Stale vault: based on Ops revision ${publication.expectedOpsRevision}, live revision is ${liveRevision}. Pull first.`);
  }
  const previewResponse = await fetch(
    `${url.replace(/\/$/u, "")}/api/ops/checklist-configuration/tree-editor/preview`,
    { method: "POST", headers, body: JSON.stringify(publication) },
  );
  const previewResult = (await previewResponse.json()) as Record<string, unknown>;
  if (!previewResponse.ok || (previewResult.result as Record<string, unknown> | undefined)?.blocked === true) {
    throw new Error(`Ops preview rejected the vault: ${JSON.stringify(previewResult)}`);
  }
  console.log("Live Ops preview accepted the publication.");
  if (!args.publish) {
    console.log("Preview only. Re-run with --publish for the audited canonical write.");
    return;
  }
  const idempotency = createHash("sha256").update(publication.sourceChecksum).digest("hex").slice(0, 24);
  const response = await fetch(
    `${url.replace(/\/$/u, "")}/api/ops/checklist-configuration/tree-editor/publish`,
    {
      method: "POST",
      headers: { ...headers, "Idempotency-Key": `obsidian-${idempotency}` },
      body: JSON.stringify(publication),
    },
  );
  const result = await response.text();
  if (!response.ok) throw new Error(`Ops publication failed: HTTP ${response.status}: ${result}`);
  console.log(`Published vault to Ops: ${result}`);
}

const args = argumentsFrom(process.argv.slice(2));
await (args.command === "pull"
  ? pull(args)
  : args.command === "verify"
    ? verify(args)
    : args.command === "preview"
      ? preview(args)
      : publish(args));
