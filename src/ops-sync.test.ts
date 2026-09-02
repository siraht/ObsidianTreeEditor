import { describe, expect, it } from "vitest";
import {
  createPublication,
  documentToOccurrenceSchedules,
  documentToRows,
  sourceChecksum,
  taskFrontmatter,
  taskPath,
  transportPublication,
  verifyRoundTrip,
  type OpsSyncManifest,
  type OutlineDocumentSource,
} from "./ops-sync.ts";

const document: OutlineDocumentSource = {
  id: "doc",
  schemaId: "third-space.checklist.v11",
  baseRevision: 10,
  draftRevision: 0,
  nodes: [
    {
      id: "task.root",
      parentId: null,
      orderKey: "a0",
      title: "Root task",
      kind: "task",
      version: 1,
      fields: {
        category: "Cold Plunges",
        priority: "P2",
        countsTowardProgress: true,
        estimatedMinutes: 3,
        elapsedMinutes: 10,
        seasonStart: "05-01",
        seasonEnd: "10-01",
        managerNotes: "Use filtered water",
        assignments: {
          weekday_opening: { included: true, order: 100 },
          monday_opening: { included: false, order: null },
        },
        occurrenceSchedules: {
          monday_opening: {
            availableLocalTime: "06:00",
            targetLocalTime: "07:00",
            hardDeadlineLocalTime: null,
            handsOnMinutes: 3,
            elapsedMinutes: 10,
            dependencyOccurrenceKeys: [],
          },
        },
        taskId: "task.root",
        subtaskPath: "",
        actionKind: "action.check",
        targetIds: ["asset.plunges"],
        objectIds: [],
        toolIds: ["tool.hose"],
        supplyIds: [],
        sopIds: ["sop.water"],
        conditionIds: [],
        identityStatus: "resolved",
        protectedSource: { extensionField: "kept" },
      },
    },
    {
      id: "task.root::child",
      parentId: "task.root",
      orderKey: "b0",
      title: "Child task",
      kind: "subtask",
      version: 2,
      fields: {
        category: "Cold Plunges",
        priority: "P3",
        countsTowardProgress: false,
        estimatedMinutes: 2,
        elapsedMinutes: 2,
        seasonStart: null,
        seasonEnd: null,
        managerNotes: "",
        assignments: { weekday_opening: { included: true, order: 110 } },
        occurrenceSchedules: {
          monday_opening: {
            availableLocalTime: "06:10",
            targetLocalTime: "07:00",
            hardDeadlineLocalTime: null,
            handsOnMinutes: 2,
            elapsedMinutes: 2,
            dependencyOccurrenceKeys: ["monday_opening:task.root"],
          },
        },
        taskId: "task.root",
        subtaskPath: "child",
        actionKind: "action.clean",
        targetIds: ["asset.plunges"],
        objectIds: [],
        toolIds: [],
        supplyIds: [],
        sopIds: [],
        conditionIds: [],
        identityStatus: "resolved",
        protectedSource: {},
      },
    },
  ],
};

const manifest: OpsSyncManifest = {
  formatVersion: 1,
  sourceSystem: "third-space-ops",
  opsSchemaVersion: 11,
  opsRevision: 10,
  treeDraftId: "draft.current",
  treeDraftRevision: 1,
  sourceChecksum: sourceChecksum(document),
  pulledAt: "2026-08-13T15:33:27.000Z",
  taskCount: 2,
  profileCount: 43,
};

describe("Ops/vault synchronization", () => {
  it("creates stable readable note paths", () => {
    expect(taskPath(document.nodes[1]!)).toBe(
      "Tasks/Cold-Plunges/task.root-child.md",
    );
  });

  it("serializes every operational field into note frontmatter", () => {
    expect(taskFrontmatter(document.nodes[0]!, manifest)).toMatchObject({
      task_id: "task.root",
      hands_on_minutes: 3,
      elapsed_minutes: 10,
      season_start: "05-01",
      target_ids: ["asset.plunges"],
      tool_ids: ["tool.hose"],
      ops_revision: 10,
      occurrence_schedules: {
        monday_opening: {
          available_local_time: "06:00",
          hands_on_minutes: 3,
        },
      },
    });
  });

  it("round trips without losing protected or nested data", () => {
    expect(verifyRoundTrip(document, manifest)).toEqual([]);
  });

  it("compiles Ops rows with protected identities and hierarchy", () => {
    const rows = documentToRows(document);
    expect(rows[0]).toMatchObject({
      extensionField: "kept",
      rowId: "task.root",
      parentRowId: "",
      level: 1,
      estimatedMinutes: 3,
      elapsedMinutes: 10,
      assignments: { weekday_opening: 100, monday_opening: null },
    });
    expect(rows[1]).toMatchObject({ parentRowId: "task.root", level: 2 });
  });

  it("compiles inherited occurrence schedules and dependency keys", () => {
    const schedules = documentToOccurrenceSchedules(document);
    expect(schedules.find((entry) => entry.occurrenceKey === "monday_opening:task.root::child"))
      .toMatchObject({
        configuredOrder: 110,
        parentOccurrenceKey: "monday_opening:task.root",
        dependencyOccurrenceKeys: ["monday_opening:task.root"],
      });
  });

  it("creates a guarded, checksummed publication payload", () => {
    const publication = createPublication(document, manifest, "staff.owner", "2026-08-13T16:00:00Z");
    expect(publication).toMatchObject({
      schemaVersion: 11,
      sourceSystem: "obsidian-tree-editor",
      sourceRevision: 2,
      expectedOpsRevision: 10,
      publishedBy: "staff.owner",
      profiles: expect.any(Array),
      rows: expect.any(Array),
      occurrenceSchedules: expect.any(Array),
    });
    expect(publication.sourceChecksum).toMatch(/^[a-f0-9]{64}$/u);
    expect(publication.profiles).toHaveLength(43);
  });

  it("previews against the exact live revision without publishing", async () => {
    const calls: { input: string; init?: RequestInit }[] = [];
    const responses = [
      new Response(JSON.stringify({ checklistConfiguration: { revision: 10 } })),
      new Response(JSON.stringify({ result: { blocked: false } })),
    ];
    const fetcher = (async (input: URL | RequestInfo, init?: RequestInit) => {
      calls.push({ input: String(input), ...(init === undefined ? {} : { init }) });
      return responses.shift()!;
    }) as typeof fetch;
    const publication = createPublication(document, manifest, "staff.owner", "2026-08-13T16:00:00Z");
    await expect(transportPublication(publication, {
      url: "https://ops.example/",
      token: "machine-token",
      publish: false,
      fetcher,
    })).resolves.toMatchObject({ liveRevision: 10, published: false, publicationResponse: null });
    expect(calls).toHaveLength(2);
    expect(calls[1]?.input.endsWith("/preview")).toBe(true);
  });

  it("fails closed for stale revisions and rejected previews", async () => {
    const publication = createPublication(document, manifest, "staff.owner", "2026-08-13T16:00:00Z");
    const stale = (async () => new Response(
      JSON.stringify({ checklistConfiguration: { revision: 11 } }),
    )) as typeof fetch;
    await expect(transportPublication(publication, {
      url: "https://ops.example",
      token: "machine-token",
      publish: true,
      fetcher: stale,
    })).rejects.toThrow("Stale vault");

    let call = 0;
    const blocked = (async () => {
      call += 1;
      return call === 1
        ? new Response(JSON.stringify({ checklistConfiguration: { revision: 10 } }))
        : new Response(JSON.stringify({ result: { blocked: true, reasons: ["cycle"] } }));
    }) as typeof fetch;
    await expect(transportPublication(publication, {
      url: "https://ops.example",
      token: "machine-token",
      publish: true,
      fetcher: blocked,
    })).rejects.toThrow("Ops preview rejected");
  });

  it("publishes once with an idempotency key after an accepted preview", async () => {
    const calls: { input: string; init?: RequestInit }[] = [];
    const responses = [
      new Response(JSON.stringify({ checklistConfiguration: { revision: 10 } })),
      new Response(JSON.stringify({ result: { blocked: false } })),
      new Response("revision 11"),
    ];
    const fetcher = (async (input: URL | RequestInfo, init?: RequestInit) => {
      calls.push({ input: String(input), ...(init === undefined ? {} : { init }) });
      return responses.shift()!;
    }) as typeof fetch;
    const publication = createPublication(document, manifest, "staff.owner", "2026-08-13T16:00:00Z");
    const result = await transportPublication(publication, {
      url: "https://ops.example",
      token: "machine-token",
      publish: true,
      fetcher,
    });
    expect(result).toMatchObject({ published: true, publicationResponse: "revision 11" });
    expect(calls[2]?.input.endsWith("/publish")).toBe(true);
    expect(new Headers(calls[2]?.init?.headers).get("Idempotency-Key")).toMatch(/^obsidian-[a-f0-9]{24}$/u);
  });

  it("surfaces transport failures without attempting a canonical write", async () => {
    const fetcher = (async () => { throw new TypeError("network offline"); }) as typeof fetch;
    const publication = createPublication(document, manifest, "staff.owner", "2026-08-13T16:00:00Z");
    await expect(transportPublication(publication, {
      url: "https://ops.example",
      token: "machine-token",
      publish: true,
      fetcher,
    })).rejects.toThrow("network offline");
  });
});
