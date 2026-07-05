import { create } from "zustand";
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type Edge,
  type EdgeChange,
  type NodeChange,
} from "@xyflow/react";
import { isValidTypedConnection } from "@/src/workflow/connection";
import {
  DEFAULT_GEMINI_MODEL,
  NODE_SPECS,
  PY_NODE_TYPE,
  getNodeInputHandles,
  type CollectedResult,
  type NextflowNode,
  type NextflowNodeData,
  type NodeKind,
  type RequestField,
  type RequestFieldType,
} from "@/src/workflow/types";
import { createDefaultWorkflow, edgeStyle } from "@/src/workflow/sample-workflow";

type Snapshot = { nodes: NextflowNode[]; edges: Edge[] };

type WorkflowApiShape = {
  id: string;
  name: string;
  graph: { nodes: any[]; edges: any[] };
  updatedAt?: string;
};

type RunApiShape = {
  id: string;
  workflowId: string;
  scope: "FULL" | "PARTIAL" | "SINGLE";
  status: "RUNNING" | "SUCCESS" | "FAILED" | "PARTIAL";
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  errorMessage: string | null;
  nodeRuns: any | null;
};

function handleKey(handle: string | null | undefined): string | null {
  if (!handle) return null;
  const idx = handle.indexOf(":");
  return idx < 0 ? handle : handle.slice(idx + 1);
}

function normalizeConnectedInputs(nodes: NextflowNode[], edges: Edge[]) {
  const connectedByNode = new Map<string, Set<string>>();
  for (const e of edges) {
    const key = handleKey(e.targetHandle);
    if (!e.target || !key) continue;
    if (!connectedByNode.has(e.target)) connectedByNode.set(e.target, new Set());
    connectedByNode.get(e.target)!.add(key);
  }

  return nodes.map((n) => {
    const nextConnected: Record<string, boolean> = { ...n.data.connectedInputs };
    for (const input of getNodeInputHandles(n.data)) {
      nextConnected[input.id] = connectedByNode.get(n.id)?.has(input.id) ?? false;
    }
    return { ...n, data: { ...n.data, connectedInputs: nextConnected } };
  });
}

function cloneSnapshot(s: Snapshot): Snapshot {
  return {
    nodes: s.nodes.map((n) => ({
      ...n,
      data: {
        ...n.data,
        inputs: { ...n.data.inputs },
        connectedInputs: { ...n.data.connectedInputs },
        outputs: { ...n.data.outputs },
        fields: n.data.fields ? n.data.fields.map((f) => ({ ...f })) : undefined,
        settings: n.data.settings ? { ...n.data.settings } : undefined,
        collected: n.data.collected ? n.data.collected.map((c) => ({ ...c })) : undefined,
      },
    })),
    edges: s.edges.map((e) => ({ ...e })),
  };
}

function updateNodeData(
  nodes: NextflowNode[],
  nodeId: string,
  transform: (data: NextflowNodeData) => NextflowNodeData
) {
  return nodes.map((node) =>
    node.id !== nodeId ? node : { ...node, data: transform(node.data) }
  );
}

function primeRunPlanOnNodes(nodes: NextflowNode[], run: RunApiShape) {
  const layers = (run.nodeRuns as { plan?: { layers?: unknown } } | null)?.plan?.layers;
  if (!Array.isArray(layers) || layers.length === 0) return nodes;

  const firstLayer = new Set<string>(
    (Array.isArray(layers[0]) ? layers[0] : []).filter(
      (nodeId): nodeId is string => typeof nodeId === "string"
    )
  );
  const plannedNodeIds = new Set<string>(
    layers
      .flatMap((layer) => (Array.isArray(layer) ? layer : []))
      .filter((nodeId): nodeId is string => typeof nodeId === "string")
  );

  return nodes.map((node) => {
    if (!plannedNodeIds.has(node.id)) return node;
    const status: NextflowNodeData["status"] = firstLayer.has(node.id) ? "running" : "idle";
    return {
      ...node,
      data: {
        ...node.data,
        outputs: node.data.kind === "gemini" ? { ...node.data.outputs, response: "" } : node.data.outputs,
        collected: node.data.kind === "response" ? [] : node.data.collected,
        status,
        errorMessage: undefined,
      },
    };
  });
}

function applyRunRecordToNodes(nodes: NextflowNode[], run: RunApiShape | undefined) {
  const nodeRuns = (run?.nodeRuns as { nodes?: Record<string, any> } | null)?.nodes;
  if (!nodeRuns) return nodes;

  return nodes.map((node) => {
    const nodeRun = nodeRuns[node.id];
    if (!nodeRun) return node;

    const status: NextflowNodeData["status"] =
      nodeRun.status === "success"
        ? "success"
        : nodeRun.status === "running"
          ? "running"
          : nodeRun.status === "failed"
            ? "error"
            : nodeRun.status === "skipped"
              ? "idle"
              : node.data.status;

    return {
      ...node,
      data: {
        ...node.data,
        status,
        outputs: nodeRun.outputs ? { ...node.data.outputs, ...nodeRun.outputs } : node.data.outputs,
        collected: Array.isArray(nodeRun.collected)
          ? (nodeRun.collected as CollectedResult[])
          : node.data.collected,
        errorMessage: nodeRun.error ? String(nodeRun.error) : undefined,
      },
    };
  });
}

function defaultDataForKind(kind: NodeKind): NextflowNodeData {
  const spec = NODE_SPECS[kind];
  const inputs: Record<string, string> = {};
  const connectedInputs: Record<string, boolean> = {};
  const outputs: Record<string, string> = {};
  for (const h of spec.inputs) {
    connectedInputs[h.id] = false;
    if (h.id === "x_percent" || h.id === "y_percent") inputs[h.id] = "0";
    else if (h.id === "width_percent" || h.id === "height_percent") inputs[h.id] = "100";
    else inputs[h.id] = "";
  }
  for (const h of spec.outputs) outputs[h.id] = "";

  const base: NextflowNodeData = {
    kind,
    label: spec.title,
    inputs,
    connectedInputs,
    outputs,
    status: "idle",
  };

  if (kind === "gemini") {
    base.model = DEFAULT_GEMINI_MODEL;
    base.settings = { temperature: 1, maxOutputTokens: 2048 };
    base.settingsOpen = false;
  }
  if (kind === "request_inputs") {
    base.fields = [{ id: `field_${rand()}`, name: "text_field", type: "text_field", value: "" }];
  }
  if (kind === "response") {
    base.collected = [];
  }
  return base;
}

function newNode(args: { kind: NodeKind; id: string; x: number; y: number }): NextflowNode {
  const { kind, id, x, y } = args;
  return {
    id,
    type: PY_NODE_TYPE,
    position: { x, y },
    deletable: NODE_SPECS[kind].deletable,
    data: defaultDataForKind(kind),
  };
}

/**
 * Persist only workflow *configuration*, never transient run state. Strips
 * per-run status/outputs/collected so reloads don't show stale badges/outputs.
 */
function sanitizeNodesForPersist(nodes: NextflowNode[]): NextflowNode[] {
  return nodes.map((n) => ({
    ...n,
    data: {
      ...n.data,
      status: "idle" as const,
      errorMessage: undefined,
      outputs: {},
      collected: n.data.kind === "response" ? [] : undefined,
      fields: n.data.fields?.map((f) => ({ ...f, status: "idle" as const, error: undefined })),
    },
  }));
}

function rand() {
  return Math.random().toString(16).slice(2, 10);
}
function nextId(prefix: string) {
  return `${prefix}-${rand()}`;
}

type WorkflowState = {
  workflowId: string | null;
  workflow: WorkflowApiShape | null;
  isLoadingWorkflow: boolean;
  isSavingWorkflow: boolean;
  workflowError: string | null;
  /** True when the last load failed — blocks saving so a fetch error can't clobber the real graph. */
  loadFailed: boolean;

  nodes: NextflowNode[];
  edges: Edge[];
  past: Snapshot[];
  future: Snapshot[];

  setActiveWorkflow: (id: string) => Promise<void>;
  loadWorkflowFromServer: (id?: string) => Promise<void>;
  saveWorkflowToServer: () => Promise<boolean>;
  renameWorkflow: (name: string) => Promise<void>;
  setGraph: (nodes: NextflowNode[], edges: Edge[]) => void;
  importGraph: (graph: { nodes: NextflowNode[]; edges: Edge[] }) => void;

  onNodesChange: (changes: NodeChange[]) => void;
  onEdgesChange: (changes: EdgeChange[]) => void;
  onConnect: (connection: Connection) => void;

  addNodeAt: (kind: NodeKind, x: number, y: number) => string;
  updateNodeInput: (nodeId: string, inputId: string, value: string) => void;
  setGeminiModel: (nodeId: string, model: string) => void;
  toggleGeminiSettings: (nodeId: string) => void;
  updateGeminiSetting: (nodeId: string, key: "temperature" | "maxOutputTokens", value: number) => void;
  deleteSelection: (selectedNodeIds: string[], selectedEdgeIds: string[]) => void;

  // Request-Inputs field management
  addField: (nodeId: string, type: RequestFieldType) => void;
  renameField: (nodeId: string, fieldId: string, name: string) => void;
  updateFieldValue: (nodeId: string, fieldId: string, value: string) => void;
  removeField: (nodeId: string, fieldId: string) => void;
  uploadImageToField: (nodeId: string, fieldId: string, file: File) => Promise<void>;

  runs: RunApiShape[];
  isLoadingRuns: boolean;
  runsError: string | null;
  expandedRunId: string | null;
  runDetailsById: Record<string, RunApiShape>;
  loadRunsFromServer: () => Promise<void>;
  createRunOnServer: (args: { scope: "FULL" | "PARTIAL" | "SINGLE"; nodeIds?: string[] }) => Promise<void>;
  toggleRunExpanded: (runId: string) => Promise<void>;

  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
};

function commit(
  get: () => WorkflowState,
  set: (partial: Partial<WorkflowState>) => void,
  before: Snapshot,
  next: Partial<Pick<WorkflowState, "nodes" | "edges">>
) {
  set({
    ...next,
    past: [...get().past, cloneSnapshot(before)],
    future: [],
  });
}

export const useWorkflowStore = create<WorkflowState>((set, get) => ({
  workflowId: null,
  workflow: null,
  isLoadingWorkflow: false,
  isSavingWorkflow: false,
  workflowError: null,
  loadFailed: false,

  nodes: [],
  edges: [],
  past: [],
  future: [],

  setActiveWorkflow: async (id) => {
    if (get().workflowId === id && get().workflow) return;
    set({
      workflowId: id,
      workflow: null,
      loadFailed: false,
      workflowError: null,
      nodes: [],
      edges: [],
      past: [],
      future: [],
      runs: [],
      runDetailsById: {},
      expandedRunId: null,
    });
    await get().loadWorkflowFromServer(id);
    await get().loadRunsFromServer();
  },

  setGraph: (nodes, edges) => {
    set({ nodes: normalizeConnectedInputs(nodes, edges), edges, past: [], future: [] });
  },

  importGraph: (graph) => {
    const before = { nodes: get().nodes, edges: get().edges };
    const nodes = normalizeConnectedInputs(graph.nodes ?? [], graph.edges ?? []);
    set({ nodes, edges: graph.edges ?? [], past: [...get().past, cloneSnapshot(before)], future: [] });
    void get().saveWorkflowToServer();
  },

  loadWorkflowFromServer: async (id) => {
    const workflowId = id ?? get().workflowId;
    if (!workflowId) return;
    set({ isLoadingWorkflow: true, workflowError: null, loadFailed: false });
    try {
      const res = await fetch(`/api/workflows/${workflowId}`, { method: "GET" });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`Failed to load workflow: ${res.status} ${text}`);
      }
      const json = (await res.json()) as { workflow: WorkflowApiShape };
      const wf = json.workflow;
      set({ workflow: wf, workflowId: wf.id });
      const nodes = (wf.graph?.nodes ?? []) as NextflowNode[];
      const edges = (wf.graph?.edges ?? []) as Edge[];
      get().setGraph(nodes, edges);
    } catch (e) {
      // Show the pre-placed nodes for context, but flag the failure so we never
      // PATCH this substitute graph over the real (unfetched) one in the DB.
      set({
        workflowError: e instanceof Error ? e.message : "Failed to load workflow",
        loadFailed: true,
      });
      if (get().nodes.length === 0) {
        const fallback = createDefaultWorkflow();
        get().setGraph(fallback.nodes, fallback.edges);
      }
    } finally {
      set({ isLoadingWorkflow: false });
    }
  },

  saveWorkflowToServer: async () => {
    const workflowId = get().workflowId;
    if (!workflowId) return false;
    // Refuse to save if the graph never loaded — avoids clobbering the real graph.
    if (get().loadFailed) {
      set({ workflowError: "Workflow failed to load; saving is disabled to protect your data." });
      return false;
    }
    set({ isSavingWorkflow: true, workflowError: null });
    try {
      const payload = { graph: { nodes: sanitizeNodesForPersist(get().nodes), edges: get().edges } };
      const res = await fetch(`/api/workflows/${workflowId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || `Failed to save workflow (${res.status})`);
      set({ workflow: json?.workflow ?? get().workflow });
      return true;
    } catch (e) {
      set({ workflowError: e instanceof Error ? e.message : "Failed to save workflow" });
      return false;
    } finally {
      set({ isSavingWorkflow: false });
    }
  },

  renameWorkflow: async (name) => {
    const workflowId = get().workflowId;
    if (!workflowId) return;
    try {
      const res = await fetch(`/api/workflows/${workflowId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || `Failed to rename workflow (${res.status})`);
      set({ workflow: json?.workflow ?? get().workflow });
    } catch (e) {
      set({ workflowError: e instanceof Error ? e.message : "Failed to rename workflow" });
    }
  },

  onNodesChange: (changes) => {
    // Guard: never let the built-in change pipeline remove pre-placed nodes.
    const protectedIds = new Set(
      get().nodes.filter((n) => !NODE_SPECS[n.data.kind].deletable).map((n) => n.id)
    );
    const filtered = changes.filter(
      (c) => !(c.type === "remove" && protectedIds.has((c as { id: string }).id))
    );
    const structural = filtered.some((c) => c.type === "remove" || c.type === "add");
    const before = { nodes: get().nodes, edges: get().edges };
    set({ nodes: applyNodeChanges(filtered, get().nodes) as NextflowNode[] });
    if (structural) {
      set({ past: [...get().past, cloneSnapshot(before)], future: [] });
    }
  },

  onEdgesChange: (changes) => {
    const structural = changes.some((c) => c.type === "remove" || c.type === "add");
    const before = { nodes: get().nodes, edges: get().edges };
    const nextEdges = applyEdgeChanges(changes, get().edges);
    set({ edges: nextEdges, nodes: normalizeConnectedInputs(get().nodes, nextEdges) });
    if (structural) {
      set({ past: [...get().past, cloneSnapshot(before)], future: [] });
    }
  },

  onConnect: (connection) => {
    const { nodes, edges } = get();
    if (!isValidTypedConnection({ connection, nodes, edges })) return;

    const before = { nodes, edges };
    const targetHandle = handleKey(connection.targetHandle);
    const nextNodes =
      connection.target && targetHandle
        ? updateNodeData(nodes, connection.target, (data) => ({
            ...data,
            connectedInputs: { ...data.connectedInputs, [targetHandle]: true },
          }))
        : nodes;

    const nextEdges = addEdge(
      { ...connection, type: "default", animated: true, style: edgeStyle() },
      edges
    );
    commit(get, set, before, { nodes: nextNodes, edges: nextEdges });
  },

  addNodeAt: (kind, x, y) => {
    if (!NODE_SPECS[kind].addable) return "";
    const before = { nodes: get().nodes, edges: get().edges };
    const id = nextId(kind);
    commit(get, set, before, { nodes: [...get().nodes, newNode({ kind, id, x, y })] });
    return id;
  },

  updateNodeInput: (nodeId, inputId, value) => {
    const node = get().nodes.find((n) => n.id === nodeId);
    if (!node || node.data.connectedInputs[inputId]) return;
    const before = { nodes: get().nodes, edges: get().edges };
    commit(get, set, before, {
      nodes: updateNodeData(get().nodes, nodeId, (data) => ({
        ...data,
        inputs: { ...data.inputs, [inputId]: value },
      })),
    });
  },

  setGeminiModel: (nodeId, model) => {
    const before = { nodes: get().nodes, edges: get().edges };
    commit(get, set, before, {
      nodes: updateNodeData(get().nodes, nodeId, (data) => ({ ...data, model })),
    });
  },

  toggleGeminiSettings: (nodeId) => {
    set({
      nodes: updateNodeData(get().nodes, nodeId, (data) => ({
        ...data,
        settingsOpen: !data.settingsOpen,
      })),
    });
  },

  updateGeminiSetting: (nodeId, key, value) => {
    const before = { nodes: get().nodes, edges: get().edges };
    commit(get, set, before, {
      nodes: updateNodeData(get().nodes, nodeId, (data) => ({
        ...data,
        settings: { ...data.settings, [key]: value },
      })),
    });
  },

  deleteSelection: (selectedNodeIds, selectedEdgeIds) => {
    // Request-Inputs and Response are exempt from deletion.
    const deletableIds = new Set(
      get().nodes.filter((n) => NODE_SPECS[n.data.kind].deletable).map((n) => n.id)
    );
    const removableNodeIds = selectedNodeIds.filter((id) => deletableIds.has(id));
    if (removableNodeIds.length === 0 && selectedEdgeIds.length === 0) return;

    const before = { nodes: get().nodes, edges: get().edges };
    const remainingNodes = get().nodes.filter((n) => !removableNodeIds.includes(n.id));
    const remainingEdges = get().edges.filter(
      (e) =>
        !selectedEdgeIds.includes(e.id) &&
        !removableNodeIds.includes(e.source) &&
        !removableNodeIds.includes(e.target)
    );
    commit(get, set, before, {
      nodes: normalizeConnectedInputs(remainingNodes, remainingEdges),
      edges: remainingEdges,
    });
  },

  addField: (nodeId, type) => {
    const node = get().nodes.find((n) => n.id === nodeId);
    if (!node || node.data.kind !== "request_inputs") return;
    const existing = node.data.fields ?? [];
    const sameType = existing.filter((f) => f.type === type).length;
    const baseName = type === "image_field" ? "image_field" : "text_field";
    const name = sameType === 0 ? baseName : `${baseName}_${sameType + 1}`;
    const field: RequestField = { id: `field_${rand()}`, name, type, value: "" };
    const before = { nodes: get().nodes, edges: get().edges };
    commit(get, set, before, {
      nodes: updateNodeData(get().nodes, nodeId, (data) => ({
        ...data,
        fields: [...(data.fields ?? []), field],
      })),
    });
  },

  renameField: (nodeId, fieldId, name) => {
    const before = { nodes: get().nodes, edges: get().edges };
    commit(get, set, before, {
      nodes: updateNodeData(get().nodes, nodeId, (data) => ({
        ...data,
        fields: (data.fields ?? []).map((f) => (f.id === fieldId ? { ...f, name } : f)),
      })),
    });
  },

  updateFieldValue: (nodeId, fieldId, value) => {
    const before = { nodes: get().nodes, edges: get().edges };
    commit(get, set, before, {
      nodes: updateNodeData(get().nodes, nodeId, (data) => ({
        ...data,
        fields: (data.fields ?? []).map((f) => (f.id === fieldId ? { ...f, value } : f)),
      })),
    });
  },

  removeField: (nodeId, fieldId) => {
    const before = { nodes: get().nodes, edges: get().edges };
    // Drop any edges originating from that field's output handle.
    const remainingEdges = get().edges.filter(
      (e) => !(e.source === nodeId && handleKey(e.sourceHandle) === fieldId)
    );
    commit(get, set, before, {
      nodes: normalizeConnectedInputs(
        updateNodeData(get().nodes, nodeId, (data) => ({
          ...data,
          fields: (data.fields ?? []).filter((f) => f.id !== fieldId),
        })),
        remainingEdges
      ),
      edges: remainingEdges,
    });
  },

  uploadImageToField: async (nodeId, fieldId, file) => {
    set({
      nodes: updateNodeData(get().nodes, nodeId, (data) => ({
        ...data,
        fields: (data.fields ?? []).map((f) =>
          f.id === fieldId ? { ...f, status: "uploading", error: undefined } : f
        ),
      })),
    });
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/uploads/image", { method: "POST", body: form });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || `Upload failed (${res.status})`);
      set({
        nodes: updateNodeData(get().nodes, nodeId, (data) => ({
          ...data,
          fields: (data.fields ?? []).map((f) =>
            f.id === fieldId ? { ...f, value: json.url, status: "idle", error: undefined } : f
          ),
        })),
      });
      void get().saveWorkflowToServer();
    } catch (e) {
      set({
        nodes: updateNodeData(get().nodes, nodeId, (data) => ({
          ...data,
          fields: (data.fields ?? []).map((f) =>
            f.id === fieldId
              ? { ...f, status: "error", error: e instanceof Error ? e.message : "Upload failed" }
              : f
          ),
        })),
      });
    }
  },

  runs: [],
  isLoadingRuns: false,
  runsError: null,
  expandedRunId: null,
  runDetailsById: {},

  loadRunsFromServer: async () => {
    const workflowId = get().workflowId;
    if (!workflowId) return;
    set({ isLoadingRuns: true, runsError: null });
    try {
      const res = await fetch(`/api/runs?workflowId=${workflowId}`, { method: "GET" });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`Failed to load runs: ${res.status} ${text}`);
      }
      const json = (await res.json()) as { runs: RunApiShape[] };
      const runs = json.runs ?? [];
      set({ runs });

      const activeRun = runs.find((run) => run.status === "RUNNING") ?? runs[0];
      if (activeRun) {
        set({ nodes: applyRunRecordToNodes(get().nodes, activeRun) });
        // keep expanded run details fresh while running
        if (get().expandedRunId === activeRun.id) {
          set({ runDetailsById: { ...get().runDetailsById, [activeRun.id]: activeRun } });
        }
      }
    } catch (e) {
      set({ runsError: e instanceof Error ? e.message : "Failed to load runs" });
    } finally {
      set({ isLoadingRuns: false });
    }
  },

  createRunOnServer: async ({ scope, nodeIds }) => {
    const saved = await get().saveWorkflowToServer();
    if (!saved) {
      set({ runsError: "Please resolve the workflow save error before running." });
      return;
    }
    const workflowId = get().workflowId;
    if (!workflowId) return;

    const res = await fetch("/api/runs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workflowId, scope, nodeIds }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      set({ runsError: `Failed to create run: ${res.status} ${text}` });
      return;
    }
    const json = (await res.json()) as { run: RunApiShape };
    set({
      runs: [json.run, ...get().runs.filter((run) => run.id !== json.run.id)],
      nodes: primeRunPlanOnNodes(get().nodes, json.run),
      runsError: null,
    });
    await get().loadRunsFromServer();
  },

  toggleRunExpanded: async (runId) => {
    if (get().expandedRunId === runId) {
      set({ expandedRunId: null });
      return;
    }
    set({ expandedRunId: runId, runsError: null });
    try {
      const res = await fetch(`/api/runs/${runId}`, { method: "GET" });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`Failed to load run details: ${res.status} ${text}`);
      }
      const json = (await res.json()) as { run: RunApiShape };
      set({ runDetailsById: { ...get().runDetailsById, [runId]: json.run } });
    } catch (e) {
      set({ runsError: e instanceof Error ? e.message : "Failed to load run details" });
    }
  },

  undo: () => {
    const past = get().past;
    if (past.length === 0) return;
    const current = { nodes: get().nodes, edges: get().edges };
    const prev = past[past.length - 1];
    set({
      nodes: cloneSnapshot(prev).nodes,
      edges: cloneSnapshot(prev).edges,
      past: get().past.slice(0, -1),
      future: [cloneSnapshot(current), ...get().future],
    });
  },

  redo: () => {
    const future = get().future;
    if (future.length === 0) return;
    const current = { nodes: get().nodes, edges: get().edges };
    const next = future[0];
    set({
      nodes: cloneSnapshot(next).nodes,
      edges: cloneSnapshot(next).edges,
      past: [...get().past, cloneSnapshot(current)],
      future: get().future.slice(1),
    });
  },

  canUndo: () => get().past.length > 0,
  canRedo: () => get().future.length > 0,
}));
