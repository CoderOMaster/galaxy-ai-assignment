"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  type Connection,
  type IsValidConnection,
  useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Clock, Download, Play, Plus, Redo2, Undo2, Upload, X } from "lucide-react";
import PyNode from "@/src/workflow/nodes/py-node";
import { NodePicker } from "./node-picker";
import { useWorkflowStore } from "@/src/stores/workflow-store";
import { isValidTypedConnection } from "@/src/workflow/connection";
import { NODE_SPECS, type NodeKind } from "@/src/workflow/types";

const HANDLE_EDGE_COLORS: Record<string, string> = {
  text: "#f59e0b",
  image_url: "#3b82f6",
  video_url: "#8b5cf6",
  audio_url: "#ec4899",
  file_url: "#06b6d4",
  number: "#ec4899",
  any: "#22c55e",
};

/* ---------------- history drawer ---------------- */

function RunHistoryDrawer({ onClose }: { onClose: () => void }) {
  const runs = useWorkflowStore((s) => s.runs);
  const isLoadingRuns = useWorkflowStore((s) => s.isLoadingRuns);
  const runsError = useWorkflowStore((s) => s.runsError);
  const expandedRunId = useWorkflowStore((s) => s.expandedRunId);
  const runDetailsById = useWorkflowStore((s) => s.runDetailsById);
  const toggleRunExpanded = useWorkflowStore((s) => s.toggleRunExpanded);
  const loadRunsFromServer = useWorkflowStore((s) => s.loadRunsFromServer);
  const nodes = useWorkflowStore((s) => s.nodes);

  const labelForNode = useCallback(
    (nodeId: string) => {
      const node = nodes.find((n) => n.id === nodeId);
      if (!node) return nodeId.slice(0, 8);
      if (node.data.kind === "gemini") return `Gemini`;
      return NODE_SPECS[node.data.kind].title;
    },
    [nodes]
  );

  const badge = (status: string) =>
    status === "SUCCESS"
      ? "bg-emerald-100 text-emerald-700"
      : status === "FAILED"
        ? "bg-red-100 text-red-600"
        : status === "RUNNING"
          ? "bg-amber-100 text-amber-700"
          : "bg-yellow-100 text-yellow-700";

  const icon = (s: string) => (s === "success" ? "✅" : s === "failed" ? "❌" : s === "running" ? "⏳" : "⚪");

  return (
    <aside className="absolute right-0 top-0 z-20 flex h-full w-[21rem] flex-col border-l border-gray-200 bg-white shadow-xl">
      <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
        <div className="text-sm font-semibold text-gray-800">Workflow History</div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void loadRunsFromServer()}
            className="h-7 rounded-md border border-gray-200 px-2.5 text-xs text-gray-600 hover:bg-gray-50"
          >
            Refresh
          </button>
          <button type="button" onClick={onClose} className="flex size-7 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100">
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {runsError ? (
          <div className="mb-2 rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-600">{runsError}</div>
        ) : null}
        {isLoadingRuns && runs.length === 0 ? (
          <div className="text-sm text-gray-400">Loading...</div>
        ) : runs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-gray-200 px-3 py-6 text-center text-sm text-gray-400">
            No runs yet. Execute the workflow to see history.
          </div>
        ) : (
          <div className="grid gap-2">
            {runs.map((run) => {
              const isExpanded = expandedRunId === run.id;
              const details = runDetailsById[run.id] ?? run;
              const nodeRuns: Record<string, any> = details.nodeRuns?.nodes ?? {};
              const layers: string[][] = details.nodeRuns?.plan?.layers ?? [];
              const orderedIds = layers.flat();
              const started = new Date(run.startedAt).toLocaleString();
              const scopeLabel = run.scope === "FULL" ? "Full Workflow" : run.scope === "PARTIAL" ? "Multi-select" : "Single Node";
              return (
                <div key={run.id} className="rounded-xl border border-gray-200 bg-white">
                  <button
                    type="button"
                    onClick={() => void toggleRunExpanded(run.id)}
                    className="flex w-full items-center justify-between px-3 py-2.5 text-left"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm text-gray-800">
                        Run #{run.id.slice(0, 6)} · {scopeLabel}
                      </div>
                      <div className="text-[11px] text-gray-400">
                        {started}
                        {run.durationMs != null ? ` · ${(run.durationMs / 1000).toFixed(1)}s` : ""}
                      </div>
                    </div>
                    <span className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-medium ${badge(run.status)}`}>{run.status}</span>
                  </button>
                  {isExpanded ? (
                    <div className="grid gap-1 border-t border-gray-100 px-3 py-2">
                      {run.errorMessage ? (
                        <div className="mb-1 rounded-md border border-red-200 bg-red-50 p-2 text-[11px] text-red-600">{run.errorMessage}</div>
                      ) : null}
                      {orderedIds.length === 0 ? (
                        <div className="text-[11px] text-gray-400">No node details.</div>
                      ) : (
                        orderedIds.map((nodeId) => {
                          const nr = nodeRuns[nodeId] ?? {};
                          const dur = nr.durationMs != null ? `${(nr.durationMs / 1000).toFixed(1)}s` : "—";
                          const out = nr.outputs && typeof nr.outputs === "object" ? Object.values(nr.outputs)[0] : undefined;
                          const outStr = typeof out === "string" ? out : out != null ? JSON.stringify(out) : "";
                          return (
                            <div key={nodeId} className="rounded-md bg-gray-50 px-2 py-1.5 text-[11px]">
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-gray-700">
                                  {icon(nr.status ?? "idle")} {labelForNode(nodeId)}
                                </span>
                                <span className="shrink-0 text-gray-400">{dur}</span>
                              </div>
                              {nr.error ? (
                                <div className="mt-0.5 truncate text-red-500">{String(nr.error)}</div>
                              ) : outStr ? (
                                <div className="mt-0.5 truncate text-gray-400" title={outStr}>→ {outStr}</div>
                              ) : null}
                            </div>
                          );
                        })
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}

/* ---------------- canvas + floating chrome ---------------- */

function WorkflowCanvas() {
  const nodes = useWorkflowStore((s) => s.nodes);
  const edges = useWorkflowStore((s) => s.edges);
  const onNodesChange = useWorkflowStore((s) => s.onNodesChange);
  const onEdgesChange = useWorkflowStore((s) => s.onEdgesChange);
  const onConnect = useWorkflowStore((s) => s.onConnect);
  const addNodeAt = useWorkflowStore((s) => s.addNodeAt);
  const deleteSelection = useWorkflowStore((s) => s.deleteSelection);
  const createRunOnServer = useWorkflowStore((s) => s.createRunOnServer);
  const undo = useWorkflowStore((s) => s.undo);
  const redo = useWorkflowStore((s) => s.redo);
  const canUndo = useWorkflowStore((s) => s.canUndo);
  const canRedo = useWorkflowStore((s) => s.canRedo);

  const workflow = useWorkflowStore((s) => s.workflow);
  const isSaving = useWorkflowStore((s) => s.isSavingWorkflow);
  const workflowError = useWorkflowStore((s) => s.workflowError);
  const renameWorkflow = useWorkflowStore((s) => s.renameWorkflow);
  const saveWorkflowToServer = useWorkflowStore((s) => s.saveWorkflowToServer);
  const importGraph = useWorkflowStore((s) => s.importGraph);
  const runs = useWorkflowStore((s) => s.runs);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const { screenToFlowPosition, fitView } = useReactFlow();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [recent, setRecent] = useState<NodeKind[]>([]);
  const [nameDraft, setNameDraft] = useState("");

  const nodeTypes = useMemo(() => ({ pyNode: PyNode }), []);

  useEffect(() => setNameDraft(workflow?.name ?? "Untitled"), [workflow?.name]);

  const nodeCount = nodes.length;
  const prevNodeCount = useRef(0);
  useEffect(() => {
    if (prevNodeCount.current === 0 && nodeCount > 0) {
      const t = window.setTimeout(() => fitView({ padding: 0.25, duration: 300 }), 80);
      prevNodeCount.current = nodeCount;
      return () => window.clearTimeout(t);
    }
    prevNodeCount.current = nodeCount;
    return;
  }, [nodeCount, fitView]);

  const selectedNodeIds = useMemo(
    () => nodes.filter((n) => n.selected && NODE_SPECS[n.data.kind].deletable).map((n) => n.id),
    [nodes]
  );

  const styledEdges = useMemo(
    () =>
      edges.map((e) => {
        const src = nodes.find((n) => n.id === e.source);
        let color = "#8b5cf6";
        if (src) {
          const h =
            src.data.kind === "request_inputs"
              ? (src.data.fields ?? []).find((f) => `out:${f.id}` === e.sourceHandle)
              : undefined;
          const vt = h ? (h.type === "image_field" ? "image_url" : "text") : undefined;
          const specOut = NODE_SPECS[src.data.kind].outputs.find((o) => `out:${o.id}` === e.sourceHandle);
          const valueType = vt ?? specOut?.valueType ?? "any";
          color = HANDLE_EDGE_COLORS[valueType] ?? "#8b5cf6";
        }
        return { ...e, animated: true, style: { ...e.style, stroke: color, strokeWidth: 2.5 } };
      }),
    [edges, nodes]
  );

  const handleConnect = useCallback((c: Connection) => onConnect(c), [onConnect]);
  const isValidConnection = useCallback<IsValidConnection>(
    (edgeOrConnection) => isValidTypedConnection({ connection: edgeOrConnection as Connection, nodes, edges }),
    [nodes, edges]
  );

  const addNodeCentered = useCallback(
    (kind: NodeKind) => {
      const el = wrapperRef.current;
      let x = 240 + Math.random() * 80;
      let y = 160 + Math.random() * 80;
      if (el) {
        const rect = el.getBoundingClientRect();
        const pos = screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
        x = pos.x - 176;
        y = pos.y - 40;
      }
      addNodeAt(kind, x, y);
      setRecent((prev) => [kind, ...prev.filter((k) => k !== kind)].slice(0, 6));
    },
    [addNodeAt, screenToFlowPosition]
  );

  const onExport = useCallback(() => {
    const payload = { name: workflow?.name ?? "workflow", graph: { nodes, edges } };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(workflow?.name ?? "workflow").replace(/\s+/g, "-").toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [edges, nodes, workflow?.name]);

  const onImport = useCallback(
    async (file: File) => {
      try {
        const parsed = JSON.parse(await file.text());
        const graph = parsed.graph ?? parsed;
        if (!Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) throw new Error("Invalid workflow JSON");
        importGraph(graph);
      } catch (e) {
        alert(e instanceof Error ? e.message : "Failed to import workflow");
      }
    },
    [importGraph]
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        if (!(event.metaKey || event.ctrlKey)) return;
      }
      const key = event.key.toLowerCase();
      const mod = navigator.platform.toLowerCase().includes("mac") ? event.metaKey : event.ctrlKey;
      if (mod && key === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if ((mod && key === "y") || (mod && key === "z" && event.shiftKey)) {
        event.preventDefault();
        redo();
      } else if (key === "delete" || key === "backspace") {
        const selectedEdgeIds = edges.filter((e) => e.selected).map((e) => e.id);
        if (selectedNodeIds.length || selectedEdgeIds.length) {
          event.preventDefault();
          deleteSelection(selectedNodeIds, selectedEdgeIds);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deleteSelection, edges, redo, selectedNodeIds, undo]);

  const runningCount = runs.filter((r) => r.status === "RUNNING").length;

  return (
    <main className="py-canvas relative min-h-0 w-full flex-1 bg-[#f6f6f8]" ref={wrapperRef}>
      <ReactFlow
        nodes={nodes}
        edges={styledEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={handleConnect}
        isValidConnection={isValidConnection}
        nodeTypes={nodeTypes}
        fitView
        deleteKeyCode={null}
        proOptions={{ hideAttribution: true }}
        defaultEdgeOptions={{ animated: true, style: { stroke: "#8b5cf6", strokeWidth: 2.5 } }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.5} color="#d4d4d8" />
        <MiniMap pannable zoomable position="bottom-right" nodeColor="#c4b5fd" maskColor="rgba(0,0,0,0.05)" />
        <Controls position="bottom-left" showInteractive={false} />
      </ReactFlow>

      {/* top-left: workflow name pill */}
      <div className="pointer-events-none absolute left-4 top-4 z-30">
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-gray-200 bg-white px-4 py-2 shadow-md">
          <input
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={() => {
              const next = nameDraft.trim();
              if (next && next !== workflow?.name) void renameWorkflow(next);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
            className="min-w-0 max-w-[16rem] bg-transparent text-sm font-semibold text-gray-800 outline-none"
          />
          <span className="text-[11px] text-gray-400">{isSaving ? "Saving…" : workflowError ? "Error" : "Saved"}</span>
        </div>
      </div>

      {/* top-right: import/export/save + Run + history */}
      <div className="pointer-events-none absolute right-4 top-4 z-30 flex items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onImport(f);
            e.target.value = "";
          }}
        />
        <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-1.5 py-1.5 shadow-md">
          <button type="button" onClick={() => fileRef.current?.click()} title="Import JSON" className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs text-gray-600 hover:bg-gray-100">
            <Upload className="size-3.5" /> Import
          </button>
          <button type="button" onClick={onExport} title="Export JSON" className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs text-gray-600 hover:bg-gray-100">
            <Download className="size-3.5" /> Export
          </button>
          <button type="button" onClick={() => void saveWorkflowToServer()} className="flex h-8 items-center rounded-lg px-2.5 text-xs text-gray-600 hover:bg-gray-100">
            Save
          </button>
        </div>
        <button
          type="button"
          onClick={() => void createRunOnServer({ scope: "FULL" })}
          className="pointer-events-auto flex h-11 items-center gap-1.5 rounded-xl bg-violet-600 px-4 text-sm font-semibold text-white shadow-md transition hover:bg-violet-500"
          title="Run whole workflow"
        >
          <Play className="size-4 fill-white" /> Run
        </button>
        <button
          type="button"
          onClick={() => setHistoryOpen((v) => !v)}
          className={[
            "pointer-events-auto relative flex size-11 items-center justify-center rounded-xl border shadow-md transition",
            historyOpen ? "border-violet-300 bg-violet-50 text-violet-600" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50",
          ].join(" ")}
          title="Workflow history"
        >
          <Clock className="size-4" />
          {runningCount > 0 ? <span className="absolute -right-1 -top-1 size-3 animate-pulse rounded-full bg-amber-400" /> : null}
        </button>
      </div>

      {/* bottom-center: add + undo/redo + run-selection */}
      <div className="pointer-events-none absolute inset-x-0 bottom-6 z-30 flex justify-center">
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-2xl border border-gray-200 bg-white px-2 py-2 shadow-lg">
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            className="flex size-10 items-center justify-center rounded-xl bg-violet-600 text-white transition hover:bg-violet-500"
            title="Add node"
          >
            <Plus className="size-5" />
          </button>
          <div className="mx-1 h-6 w-px bg-gray-200" />
          <button type="button" onClick={undo} disabled={!canUndo()} className="flex size-10 items-center justify-center rounded-xl text-gray-500 hover:bg-gray-100 disabled:opacity-30" title="Undo">
            <Undo2 className="size-4" />
          </button>
          <button type="button" onClick={redo} disabled={!canRedo()} className="flex size-10 items-center justify-center rounded-xl text-gray-500 hover:bg-gray-100 disabled:opacity-30" title="Redo">
            <Redo2 className="size-4" />
          </button>
          {selectedNodeIds.length > 0 ? (
            <>
              <div className="mx-1 h-6 w-px bg-gray-200" />
              <button
                type="button"
                onClick={() => void createRunOnServer({ scope: "PARTIAL", nodeIds: selectedNodeIds })}
                className="flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-gray-700 hover:bg-gray-100"
                title="Run selected nodes"
              >
                <Play className="size-4" /> Run selection ({selectedNodeIds.length})
              </button>
            </>
          ) : null}
        </div>
      </div>

      <NodePicker open={pickerOpen} onClose={() => setPickerOpen(false)} onPick={addNodeCentered} recentKinds={recent} />

      {historyOpen ? <RunHistoryDrawer onClose={() => setHistoryOpen(false)} /> : null}
    </main>
  );
}

function WorkflowBuilderContent({ workflowId }: { workflowId: string }) {
  const setActiveWorkflow = useWorkflowStore((s) => s.setActiveWorkflow);
  const loadRunsFromServer = useWorkflowStore((s) => s.loadRunsFromServer);
  const saveWorkflowToServer = useWorkflowStore((s) => s.saveWorkflowToServer);
  const runs = useWorkflowStore((s) => s.runs);
  const nodes = useWorkflowStore((s) => s.nodes);
  const edges = useWorkflowStore((s) => s.edges);
  const isLoadingWorkflow = useWorkflowStore((s) => s.isLoadingWorkflow);
  const activeWorkflowId = useWorkflowStore((s) => s.workflowId);
  const skipFirstSave = useRef(true);

  useEffect(() => {
    skipFirstSave.current = true;
    void setActiveWorkflow(workflowId);
  }, [setActiveWorkflow, workflowId]);

  useEffect(() => {
    if (isLoadingWorkflow || activeWorkflowId !== workflowId) return;
    if (skipFirstSave.current) {
      skipFirstSave.current = false;
      return;
    }
    const timer = window.setTimeout(() => void saveWorkflowToServer(), 1200);
    return () => window.clearTimeout(timer);
  }, [nodes, edges, isLoadingWorkflow, activeWorkflowId, workflowId, saveWorkflowToServer]);

  useEffect(() => {
    if (runs.some((r) => r.status === "RUNNING")) {
      const timer = window.setInterval(() => void loadRunsFromServer(), 2000);
      return () => window.clearInterval(timer);
    }
    return;
  }, [loadRunsFromServer, runs]);

  return (
    <div className="flex h-[calc(100vh-3rem)] flex-col">
      <WorkflowCanvas />
    </div>
  );
}

export default function WorkflowBuilder({ workflowId }: { workflowId: string }) {
  return (
    <ReactFlowProvider>
      <WorkflowBuilderContent workflowId={workflowId} />
    </ReactFlowProvider>
  );
}
