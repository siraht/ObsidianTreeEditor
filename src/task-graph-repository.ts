import { normalizePath, TFile, TFolder, type App } from "obsidian";
import type { TaskGraph, TaskGraphEdge } from "./task-graph.ts";
import { buildTaskGraph } from "./task-graph.ts";

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((entry): entry is string => typeof entry === "string" && entry !== ""))]
    : [];
}

export class TaskGraphRepository {
  readonly #app: App;

  constructor(app: App) {
    this.#app = app;
  }

  load(): TaskGraph {
    return buildTaskGraph(
      this.#sourceFiles().map((file) => ({
        path: file.path,
        frontmatter: this.#app.metadataCache.getFileCache(file)?.frontmatter ?? {},
      })),
    );
  }

  #sourceFiles(): TFile[] {
    const files: TFile[] = [];
    for (const path of ["Tasks", "Checklists", "Inbox"]) {
      const root = this.#app.vault.getAbstractFileByPath(path);
      if (root instanceof TFolder) this.#collectMarkdown(root, files);
    }
    return files;
  }

  #collectMarkdown(folder: TFolder, files: TFile[]): void {
    for (const child of folder.children) {
      if (child instanceof TFolder) this.#collectMarkdown(child, files);
      else if (child instanceof TFile && child.extension === "md") files.push(child);
    }
  }

  async openTask(taskId: string): Promise<void> {
    const node = this.load().nodes.find((candidate) => candidate.id === taskId);
    if (node === undefined) throw new Error(`Task ${taskId} no longer exists.`);
    const file = this.#app.vault.getAbstractFileByPath(node.path);
    if (!(file instanceof TFile)) throw new Error(`Task note ${node.path} no longer exists.`);
    await this.#app.workspace.getLeaf(false).openFile(file);
  }

  async createTask(): Promise<string> {
    const id = `proposal.obsidian.${crypto.randomUUID()}`;
    const timestamp = new Date().toISOString().replace(/[.:]/gu, "-");
    const path = normalizePath(`Inbox/New task ${timestamp}.md`);
    const content = `---\nthird_space_type: third-space-task\ntask_id: ${id}\ntitle: New task\nnode_kind: task_proposal\nparent_task_id: null\norder_key: proposal\nnode_version: 1\narchived: false\ncategory: Unclassified\npriority: P3\ncounts_toward_progress: true\nhands_on_minutes: null\nelapsed_minutes: null\nseason_start: null\nseason_end: null\nmanager_notes: ''\nassignments: {}\noccurrence_schedules: {}\ndependencies: []\ncanonical_task_id: ''\nsubtask_path: ''\naction_kind: ''\ntarget_ids: []\nobject_ids: []\ntool_ids: []\nsupply_ids: []\nsop_ids: []\ncondition_ids: []\nidentity_status: proposal\nprotected_source: {}\n---\n# New task\n\nDescribe and classify the task here. Resolve its canonical identity through the guarded sync workflow before publication.\n`;
    const inbox = this.#app.vault.getAbstractFileByPath("Inbox");
    if (inbox === null) await this.#app.vault.createFolder("Inbox");
    else if (!(inbox instanceof TFolder)) throw new Error("Inbox exists but is not a folder.");
    const file = await this.#app.vault.create(path, content);
    await this.#app.workspace.getLeaf(false).openFile(file);
    return id;
  }

  async addDependency(
    source: string,
    target: string,
    profileKey: string | null,
    sourceProfileKey = profileKey,
  ): Promise<void> {
    const file = this.#taskFile(target);
    await this.#app.fileManager.processFrontMatter(file, (frontmatter) => {
      const values = frontmatter as Record<string, unknown>;
      if (profileKey === null) {
        values.dependencies = [...new Set([...stringList(values.dependencies), source])];
        return;
      }
      const schedules = record(values.occurrence_schedules);
      const schedule = record(schedules[profileKey]);
      const dependencyKey = `${sourceProfileKey ?? profileKey}:${source}`;
      schedule.dependency_occurrence_keys = [
        ...new Set([...stringList(schedule.dependency_occurrence_keys), dependencyKey]),
      ];
      schedules[profileKey] = schedule;
      values.occurrence_schedules = schedules;
    });
  }

  async removeDependency(edge: TaskGraphEdge): Promise<void> {
    const file = this.#taskFile(edge.target);
    await this.#app.fileManager.processFrontMatter(file, (frontmatter) => {
      const values = frontmatter as Record<string, unknown>;
      if (edge.kind === "task" || edge.profileKey === null) {
        values.dependencies = stringList(values.dependencies).filter(
          (candidate) => candidate !== edge.source,
        );
        return;
      }
      const schedules = record(values.occurrence_schedules);
      const schedule = record(schedules[edge.profileKey]);
      const dependencyKey = `${edge.sourceProfileKey ?? edge.profileKey}:${edge.source}`;
      schedule.dependency_occurrence_keys = stringList(schedule.dependency_occurrence_keys).filter(
        (candidate) => candidate !== dependencyKey,
      );
      schedules[edge.profileKey] = schedule;
      values.occurrence_schedules = schedules;
    });
  }

  #taskFile(taskId: string): TFile {
    const node = this.load().nodes.find((candidate) => candidate.id === taskId);
    if (node === undefined) throw new Error(`Task ${taskId} no longer exists.`);
    const file = this.#app.vault.getAbstractFileByPath(node.path);
    if (!(file instanceof TFile)) throw new Error(`Task note ${node.path} no longer exists.`);
    return file;
  }
}
