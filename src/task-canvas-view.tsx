import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type NodeProps,
  type ReactFlowInstance,
  type Viewport,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { ItemView, Notice, type WorkspaceLeaf } from "obsidian";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { hasDependencyCycle, visibleChecklistKeys, type TaskGraph, type TaskGraphEdge, type TaskGraphNode } from "./task-graph.ts";
import { TaskGraphRepository } from "./task-graph-repository.ts";
import {
  DEFAULT_TASK_CANVAS_STATE,
  TASK_CANVAS_BADGES,
  type TaskCanvasBadge,
  type TaskCanvasState,
} from "./task-canvas-state.ts";
import { layoutTaskNodes, timelineTicks, type CanvasLayoutMode } from "./task-layout.ts";
import { resolveAssignment } from "./third-space-profiles.ts";

export const TASK_CANVAS_VIEW_TYPE = "tree-editor-task-canvas";

interface CanvasNodeData extends Record<string, unknown> {
  task: TaskGraphNode;
  visibleBadges: readonly TaskCanvasBadge[];
  profileKey: string | null;
  pinned: boolean;
  dependencyCount: number;
  openTask(id: string): void;
  togglePin(id: string): void;
  nudgeTask(id: string, x: number, y: number): void;
}

interface CanvasEdgeData extends Record<string, unknown> {
  semantic: TaskGraphEdge | null;
}

type CanvasNode = Node<CanvasNodeData, "task">;
type CanvasEdge = Edge<CanvasEdgeData>;

export interface TaskCanvasViewOptions {
  repository: TaskGraphRepository;
  getState: () => TaskCanvasState;
  saveState: (state: TaskCanvasState) => Promise<void>;
  onDispose: (view: TaskCanvasView) => void;
}

function cadenceLabel(task: TaskGraphNode): string {
  const profileRuns = Object.values(task.occurrenceSchedules).length;
  if (profileRuns === 7) return "Daily";
  if (profileRuns === 5) return "Weekdays";
  if (profileRuns === 1) return "Weekly";
  return profileRuns > 0 ? `${profileRuns}× / wk` : "Unscheduled";
}

function taskBadges(data: CanvasNodeData): { key: TaskCanvasBadge; label: string; tone?: string }[] {
  const task = data.task;
  const checklists = visibleChecklistKeys(task);
  const season = task.seasonStart && task.seasonEnd ? `${task.seasonStart}–${task.seasonEnd}` : "Year-round";
  const values: Record<TaskCanvasBadge, { label: string; tone?: string }> = {
    category: { label: task.category, ...(task.category === "Unclassified" ? { tone: "missing" } : {}) },
    priority: { label: task.priority, ...(task.priority === "" ? { tone: "missing" } : {}) },
    checklists: { label: `${checklists.length} lists`, ...(checklists.length === 0 ? { tone: "quiet" } : {}) },
    cadence: { label: cadenceLabel(task), ...(Object.keys(task.occurrenceSchedules).length === 0 ? { tone: "quiet" } : {}) },
    hands: { label: task.handsOnMinutes === null ? "🤙 —" : `🤙 ${task.handsOnMinutes}m`, ...(task.handsOnMinutes === null ? { tone: "missing" } : {}) },
    elapsed: { label: task.elapsedMinutes === null ? "🟰 —" : `🟰 ${task.elapsedMinutes}m`, ...(task.elapsedMinutes === null ? { tone: "missing" } : {}) },
    season: { label: season },
    action: { label: task.actionKind || "Action needed", ...(task.actionKind === "" ? { tone: "missing" } : {}) },
    targets: { label: task.targetIds.length ? `${task.targetIds.length} target${task.targetIds.length === 1 ? "" : "s"}` : "Target needed", ...(task.targetIds.length === 0 ? { tone: "missing" } : {}) },
    objects: { label: task.objectIds.length ? `${task.objectIds.length} object${task.objectIds.length === 1 ? "" : "s"}` : "No objects", ...(task.objectIds.length === 0 ? { tone: "quiet" } : {}) },
    tools: { label: task.toolIds.length ? `${task.toolIds.length} tool${task.toolIds.length === 1 ? "" : "s"}` : "No tools", ...(task.toolIds.length === 0 ? { tone: "quiet" } : {}) },
    supplies: { label: task.supplyIds.length ? `${task.supplyIds.length} suppl${task.supplyIds.length === 1 ? "y" : "ies"}` : "No supplies", ...(task.supplyIds.length === 0 ? { tone: "quiet" } : {}) },
    sops: { label: task.sopIds.length ? `${task.sopIds.length} SOP${task.sopIds.length === 1 ? "" : "s"}` : "No SOPs", ...(task.sopIds.length === 0 ? { tone: "quiet" } : {}) },
    conditions: { label: task.conditionIds.length ? `${task.conditionIds.length} condition${task.conditionIds.length === 1 ? "" : "s"}` : "No conditions", ...(task.conditionIds.length === 0 ? { tone: "quiet" } : {}) },
    progress: { label: task.countsTowardProgress ? "Counts toward progress" : "Excluded from progress", ...(task.countsTowardProgress ? {} : { tone: "quiet" }) },
    notes: { label: task.managerNotes ? "Manager note" : "No manager note", ...(task.managerNotes ? {} : { tone: "quiet" }) },
    dependencies: { label: `${data.dependencyCount} dep${data.dependencyCount === 1 ? "" : "s"}`, ...(data.dependencyCount === 0 ? { tone: "quiet" } : {}) },
  };
  return data.visibleBadges.map((key) => ({ key, ...values[key] }));
}

const TaskCard = memo(function TaskCard({ data, selected }: NodeProps<CanvasNode>) {
  const task = data.task;
  const classes = [
    "tree-task-node",
    selected ? "is-selected" : "",
    task.archived ? "is-archived" : "",
    task.identityStatus !== "resolved" ? "needs-identity" : "",
  ].filter(Boolean).join(" ");
  return (
    <article
      className={classes}
      aria-label={`${task.title}. ${task.category}. ${cadenceLabel(task)}. Use arrow keys to move.`}
      tabIndex={0}
      onKeyDown={(event) => {
        const distance = event.shiftKey ? 24 : 6;
        const directions: Partial<Record<string, readonly [number, number]>> = {
          ArrowLeft: [-distance, 0],
          ArrowRight: [distance, 0],
          ArrowUp: [0, -distance],
          ArrowDown: [0, distance],
        };
        const direction = directions[event.key];
        if (direction === undefined) return;
        event.preventDefault();
        data.nudgeTask(task.id, direction[0], direction[1]);
      }}
    >
      <Handle id="dependency-in" type="target" position={Position.Left} className="tree-task-node__handle tree-task-node__handle--in" aria-label={`Connect a prerequisite into ${task.title}`} />
      <div className="tree-task-node__eyebrow">
        <span>{task.nodeKind.replaceAll("_", " ")}</span>
        <span>{data.pinned ? "PINNED" : task.id.slice(0, 18)}</span>
      </div>
      <button className="tree-task-node__title nodrag" onClick={() => data.openTask(task.id)} title="Open this Markdown note">
        {task.title}
      </button>
      <div className="tree-task-node__badges" aria-label="Visible task fields">
        {taskBadges(data).map((badge) => (
          <span key={badge.key} className={`tree-task-badge tree-task-badge--${badge.key}${badge.tone ? ` is-${badge.tone}` : ""}`} title={badge.key}>
            {badge.label}
          </span>
        ))}
      </div>
      <div className="tree-task-node__actions nodrag">
        <button onClick={() => data.togglePin(task.id)} aria-pressed={data.pinned}>{data.pinned ? "Unpin" : "Pin"}</button>
        <button onClick={() => data.openTask(task.id)}>Open note ↗</button>
      </div>
      <Handle id="dependency-out" type="source" position={Position.Right} className="tree-task-node__handle tree-task-node__handle--out" aria-label={`Create a dependency from ${task.title}`} />
    </article>
  );
});

const nodeTypes = { task: TaskCard };

function visibleGraph(graph: TaskGraph, profileKey: string | null, query: string, showArchived: boolean): {
  nodes: TaskGraphNode[];
  edges: TaskGraphEdge[];
} {
  const normalized = query.trim().toLocaleLowerCase();
  const edges = graph.edges.filter(
    (edge) => profileKey === null || edge.kind === "task" || edge.profileKey === profileKey || edge.sourceProfileKey === profileKey,
  );
  const connected = new Set(edges.flatMap((edge) => [edge.source, edge.target]));
  const nodes = graph.nodes.filter((node) => {
    if (!showArchived && node.archived) return false;
    const profileVisible = profileKey === null || resolveAssignment(node.assignments, profileKey).included || connected.has(node.id);
    const queryVisible = normalized === "" || [node.title, node.category, node.id, node.actionKind, ...node.targetIds]
      .some((value) => value.toLocaleLowerCase().includes(normalized));
    return profileVisible && queryVisible;
  });
  const ids = new Set(nodes.map((node) => node.id));
  return { nodes, edges: edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target)) };
}

function displayEdges(
  nodes: readonly TaskGraphNode[],
  edges: readonly TaskGraphEdge[],
  mode: CanvasLayoutMode,
): CanvasEdge[] {
  if (mode === "hierarchy") {
    const ids = new Set(nodes.map((node) => node.id));
    return nodes.flatMap((node) =>
      node.parentId !== null && ids.has(node.parentId)
        ? [{
            id: `parent:${node.parentId}->${node.id}`,
            source: node.parentId,
            target: node.id,
            type: "smoothstep",
            deletable: false,
            data: { semantic: null },
            className: "tree-task-edge tree-task-edge--hierarchy",
          } satisfies CanvasEdge]
        : [],
    );
  }
  return edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: "dependency-out",
    targetHandle: "dependency-in",
    type: "smoothstep",
    data: { semantic: edge },
    className: `tree-task-edge tree-task-edge--${edge.kind}`,
    markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
    label: edge.kind === "occurrence" ? edge.profileKey?.replaceAll("_", " ") : "depends",
    ariaLabel: `${edge.target} depends on ${edge.source}`,
  }));
}

interface TaskCanvasAppProps {
  graph: TaskGraph;
  repository: TaskGraphRepository;
  initialState: TaskCanvasState;
  saveState: (state: TaskCanvasState) => Promise<void>;
}

function TaskCanvasApp({ graph, repository, initialState, saveState }: TaskCanvasAppProps) {
  const [settings, setSettings] = useState(initialState);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("Ready");
  const [nodes, setNodes] = useState<CanvasNode[]>([]);
  const [edges, setEdges] = useState<CanvasEdge[]>([]);
  const [layoutRevision, setLayoutRevision] = useState(0);
  const [liveViewport, setLiveViewport] = useState(initialState.viewport);
  const instance = useRef<ReactFlowInstance<CanvasNode, CanvasEdge> | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const selection = useMemo(
    () => visibleGraph(graph, settings.profileKey, query, settings.showArchived),
    [graph, query, settings.profileKey, settings.showArchived],
  );

  const persist = useCallback((next: TaskCanvasState) => {
    settingsRef.current = next;
    setSettings(next);
    void saveState(next).catch((error: unknown) => {
      setStatus(`Could not save canvas: ${String(error)}`);
    });
  }, [saveState]);

  const openTask = useCallback((id: string) => {
    void repository.openTask(id).catch((error: unknown) => new Notice(String(error)));
  }, [repository]);

  const togglePin = useCallback((id: string) => {
    const current = settingsRef.current;
    const pinned = new Set(current.pinnedIds);
    if (pinned.has(id)) pinned.delete(id);
    else pinned.add(id);
    persist({ ...current, pinnedIds: [...pinned] });
  }, [persist]);

  const nudgeTask = useCallback((id: string, x: number, y: number) => {
    const currentNode = instance.current?.getNode(id);
    if (currentNode === undefined) return;
    const position = { x: currentNode.position.x + x, y: currentNode.position.y + y };
    setNodes((current) => current.map((node) => node.id === id ? { ...node, position } : node));
    const current = settingsRef.current;
    persist({
      ...current,
      positions: { ...current.positions, [id]: position },
      pinnedIds: [...new Set([...current.pinnedIds, id])],
    });
  }, [persist]);

  useEffect(() => {
    let current = true;
    const pinned = new Set(settings.pinnedIds);
    void layoutTaskNodes(selection.nodes, selection.edges, {
      mode: settings.mode,
      profileKey: settings.profileKey,
      savedPositions: settings.positions,
      pinnedIds: pinned,
    }).then((positions) => {
      if (!current) return;
      const dependencyCount = new Map<string, number>();
      for (const edge of selection.edges) dependencyCount.set(edge.target, (dependencyCount.get(edge.target) ?? 0) + 1);
      setNodes(selection.nodes.map((task) => ({
        id: task.id,
        type: "task",
        position: positions[task.id] ?? { x: 0, y: 0 },
        data: {
          task,
          visibleBadges: settings.visibleBadges,
          profileKey: settings.profileKey,
          pinned: pinned.has(task.id),
          dependencyCount: dependencyCount.get(task.id) ?? 0,
          openTask,
          togglePin,
          nudgeTask,
        },
        ariaLabel: `${task.title}, ${task.category}`,
      })));
      setEdges(displayEdges(selection.nodes, selection.edges, settings.mode));
      setStatus(`${selection.nodes.length} tasks · ${selection.edges.length} operational dependencies`);
    }).catch((error: unknown) => setStatus(`Layout failed: ${String(error)}`));
    return () => { current = false; };
  }, [layoutRevision, nudgeTask, openTask, selection, settings.mode, settings.pinnedIds, settings.positions, settings.profileKey, settings.visibleBadges, togglePin]);

  const onNodesChange = useCallback((changes: NodeChange<CanvasNode>[]) => {
    setNodes((current) => applyNodeChanges(changes, current));
  }, []);
  const onEdgesChange = useCallback((changes: EdgeChange<CanvasEdge>[]) => {
    setEdges((current) => applyEdgeChanges(changes, current));
  }, []);

  const validConnection = useCallback((connection: Connection | CanvasEdge): boolean => {
    if (!connection.source || !connection.target || connection.source === connection.target) return false;
    if (selection.edges.some((edge) => edge.source === connection.source && edge.target === connection.target)) return false;
    return !hasDependencyCycle(
      selection.nodes.map((node) => node.id),
      selection.edges,
      { source: connection.source, target: connection.target },
    );
  }, [selection]);

  const onConnect = useCallback((connection: Connection) => {
    if (!validConnection(connection) || connection.source === null || connection.target === null) {
      setStatus("Dependency rejected: choose two different tasks and keep the graph acyclic.");
      return;
    }
    setStatus("Saving dependency…");
    void repository.addDependency(connection.source, connection.target, settingsRef.current.profileKey)
      .then(() => setStatus("Dependency saved to Markdown."))
      .catch((error: unknown) => setStatus(`Dependency failed: ${String(error)}`));
  }, [repository, validConnection]);

  const onEdgesDelete = useCallback((removed: CanvasEdge[]) => {
    const semantic = removed.flatMap((edge) => edge.data?.semantic ? [edge.data.semantic] : []);
    void Promise.all(semantic.map((edge) => repository.removeDependency(edge)))
      .then(() => setStatus(`${semantic.length} dependency edge${semantic.length === 1 ? "" : "s"} removed.`))
      .catch((error: unknown) => setStatus(`Could not remove dependency: ${String(error)}`));
  }, [repository]);

  const changeMode = (mode: CanvasLayoutMode): void => {
    persist({ ...settingsRef.current, mode });
    setLayoutRevision((value) => value + 1);
  };
  const changeProfile = (profileKey: string): void => {
    persist({ ...settingsRef.current, profileKey: profileKey || null });
    setLayoutRevision((value) => value + 1);
  };
  const toggleBadge = (badge: TaskCanvasBadge): void => {
    const current = settingsRef.current;
    const visible = new Set(current.visibleBadges);
    if (visible.has(badge)) visible.delete(badge);
    else visible.add(badge);
    persist({ ...current, visibleBadges: [...visible] });
  };

  const timeline = settings.mode === "timeline" ? timelineTicks() : [];

  return (
    <section className="tree-task-canvas-shell">
      <header className="tree-task-canvas-toolbar" aria-label="Task canvas controls">
        <div className="tree-task-canvas-brand">
          <span className="tree-task-canvas-brand__mark" aria-hidden="true">TS</span>
          <span><strong>Operations graph</strong><small>Dependencies · time · hierarchy</small></span>
        </div>
        <label className="tree-task-canvas-field">
          <span>View</span>
          <select value={settings.mode} onChange={(event) => changeMode(event.target.value as CanvasLayoutMode)}>
            <option value="dependency">Dependency map</option>
            <option value="hierarchy">Mind map</option>
            <option value="timeline">Timeline</option>
            <option value="manual">Manual canvas</option>
          </select>
        </label>
        <label className="tree-task-canvas-field">
          <span>Checklist</span>
          <select value={settings.profileKey ?? ""} onChange={(event) => changeProfile(event.target.value)}>
            <option value="">All tasks</option>
            {graph.profiles.map((profile) => <option key={profile.key} value={profile.key}>{profile.shortLabel}</option>)}
          </select>
        </label>
        <label className="tree-task-canvas-search">
          <span className="sr-only">Search tasks</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search title, category, target…" />
        </label>
        <details className="tree-task-canvas-badges">
          <summary>Indicators <span>{settings.visibleBadges.length}</span></summary>
          <div>
            {TASK_CANVAS_BADGES.map((badge) => (
              <label key={badge}>
                <input type="checkbox" checked={settings.visibleBadges.includes(badge)} onChange={() => toggleBadge(badge)} />
                {badge}
              </label>
            ))}
          </div>
        </details>
        <label className="tree-task-canvas-toggle">
          <input type="checkbox" checked={settings.showArchived} onChange={(event) => persist({ ...settingsRef.current, showArchived: event.target.checked })} />
          Archived
        </label>
        <button onClick={() => setLayoutRevision((value) => value + 1)}>Reflow</button>
        <button onClick={() => void instance.current?.fitView({ padding: 0.14, duration: 350 })}>Fit</button>
        <button className="mod-cta" onClick={() => void repository.createTask().catch((error: unknown) => setStatus(String(error)))}>+ Task note</button>
      </header>
      <div className="tree-task-canvas-stage">
        {timeline.length > 0 && (
          <div className="tree-task-timeline-ruler" aria-hidden="true">
            {timeline.map((tick) => (
              <span key={tick.label} style={{ left: `${tick.x * liveViewport.zoom + liveViewport.x}px` }}>
                {tick.label}
              </span>
            ))}
          </div>
        )}
        <ReactFlow<CanvasNode, CanvasEdge>
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onInit={(flow) => { instance.current = flow; }}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          isValidConnection={validConnection}
          onEdgesDelete={onEdgesDelete}
          onNodeDragStop={(_event, node) => {
            const current = settingsRef.current;
            const pinned = new Set(current.pinnedIds).add(node.id);
            persist({
              ...current,
              mode: current.mode === "manual" ? "manual" : current.mode,
              positions: { ...current.positions, [node.id]: node.position },
              pinnedIds: [...pinned],
            });
          }}
          onMoveEnd={(_event, viewport: Viewport) => persist({ ...settingsRef.current, viewport })}
          onMove={(_event, viewport: Viewport) => setLiveViewport(viewport)}
          defaultViewport={settings.viewport}
          fitView={false}
          minZoom={0.08}
          maxZoom={2.2}
          snapToGrid
          snapGrid={[12, 12]}
          deleteKeyCode={["Backspace", "Delete"]}
          selectionKeyCode="Shift"
          multiSelectionKeyCode={["Meta", "Control"]}
          panOnScroll
          zoomOnDoubleClick={false}
          nodesFocusable
          edgesFocusable
          aria-label="Third Space task dependency canvas"
          colorMode="system"
          proOptions={{ hideAttribution: false }}
        >
          <Background variant={BackgroundVariant.Lines} gap={24} size={1} color="var(--tree-canvas-grid)" />
          <Controls showInteractive={false} position="bottom-left" />
          <MiniMap pannable zoomable nodeStrokeWidth={2} position="bottom-right" ariaLabel="Task canvas minimap" />
        </ReactFlow>
      </div>
      <footer className="tree-task-canvas-status" aria-live="polite">
        <span>{status}</span>
        <span>{graph.issues.length ? `${graph.issues.length} validation issue${graph.issues.length === 1 ? "" : "s"}` : "Vault graph valid"}</span>
        <span>Drag right port → left port to add a prerequisite</span>
      </footer>
    </section>
  );
}

export class TaskCanvasView extends ItemView {
  readonly #options: TaskCanvasViewOptions;
  #root: Root | null = null;

  constructor(leaf: WorkspaceLeaf, options: TaskCanvasViewOptions) {
    super(leaf);
    this.#options = options;
  }

  getViewType(): string {
    return TASK_CANVAS_VIEW_TYPE;
  }

  getDisplayText(): string {
    return "Task Canvas";
  }

  getIcon(): string {
    return "git-fork";
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("tree-task-canvas-view");
    this.#root = createRoot(this.contentEl);
    this.refresh();
  }

  refresh(): void {
    this.#root?.render(
      <TaskCanvasApp
        graph={this.#options.repository.load()}
        repository={this.#options.repository}
        initialState={this.#options.getState() ?? DEFAULT_TASK_CANVAS_STATE}
        saveState={(state) => this.#options.saveState(state)}
      />,
    );
  }

  async onClose(): Promise<void> {
    this.#root?.unmount();
    this.#root = null;
    this.#options.onDispose(this);
  }
}
