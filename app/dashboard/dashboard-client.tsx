"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Loader2,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  Workflow as WorkflowIcon,
} from "lucide-react";

type WorkflowListItem = {
  id: string;
  name: string;
  updatedAt: string;
  createdAt: string;
  nodeCount: number;
  latestStatus: "RUNNING" | "SUCCESS" | "FAILED" | "PARTIAL" | null;
};

function timeAgo(iso: string) {
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

function StatusBadge({ status }: { status: WorkflowListItem["latestStatus"] }) {
  if (!status) return null;
  const map: Record<string, string> = {
    RUNNING: "bg-amber-500/20 text-amber-200 border-amber-500/30",
    SUCCESS: "bg-emerald-500/20 text-emerald-200 border-emerald-500/30",
    FAILED: "bg-red-500/20 text-red-200 border-red-500/30",
    PARTIAL: "bg-yellow-500/20 text-yellow-200 border-yellow-500/30",
  };
  return (
    <span className={`rounded border px-2 py-0.5 text-[10px] ${map[status]}`}>
      {status === "RUNNING" ? "In progress" : status.toLowerCase()}
    </span>
  );
}

export default function DashboardClient() {
  const router = useRouter();
  const [workflows, setWorkflows] = useState<WorkflowListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/workflows");
      if (!res.ok) throw new Error(`Failed to load workflows (${res.status})`);
      const json = (await res.json()) as { workflows: WorkflowListItem[] };
      setWorkflows(json.workflows ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load workflows");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createWorkflow = useCallback(async () => {
    setCreating(true);
    try {
      const res = await fetch("/api/workflows", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Untitled workflow" }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || "Failed to create workflow");
      router.push(`/workflow/${json.workflow.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create workflow");
      setCreating(false);
    }
  }, [router]);

  const doRename = useCallback(
    async (id: string) => {
      const name = renameDraft.trim();
      setRenamingId(null);
      if (!name) return;
      setWorkflows((prev) => prev.map((w) => (w.id === id ? { ...w, name } : w)));
      await fetch(`/api/workflows/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      });
    },
    [renameDraft]
  );

  const doDelete = useCallback(async (id: string) => {
    setMenuOpenId(null);
    if (!window.confirm("Delete this workflow and its run history? This cannot be undone.")) return;
    setWorkflows((prev) => prev.filter((w) => w.id !== id));
    await fetch(`/api/workflows/${id}`, { method: "DELETE" });
  }, []);

  return (
    <div className="mx-auto max-w-5xl px-5 py-8" onClick={() => setMenuOpenId(null)}>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-white">Your workflows</h1>
          <p className="mt-1 text-sm text-white/45">Build and run LLM workflows with Py.</p>
        </div>
        <button
          type="button"
          onClick={createWorkflow}
          disabled={creating}
          className="flex h-10 items-center gap-2 rounded-xl bg-violet-500 px-4 text-sm font-medium text-white transition hover:bg-violet-400 disabled:opacity-50"
        >
          {creating ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          Create New Workflow
        </button>
      </div>

      {error ? (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-100">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-white/40">
          <Loader2 className="size-4 animate-spin" /> Loading...
        </div>
      ) : workflows.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-white/10 px-6 py-16 text-center">
          <span className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-white/5 text-white/40">
            <WorkflowIcon className="size-7" />
          </span>
          <div className="text-lg font-medium text-white">No workflows yet</div>
          <p className="mb-5 mt-1 max-w-sm text-sm text-white/45">
            Create your first workflow to start building an LLM pipeline on the canvas.
          </p>
          <button
            type="button"
            onClick={createWorkflow}
            disabled={creating}
            className="flex h-10 items-center gap-2 rounded-xl bg-violet-500 px-4 text-sm font-medium text-white hover:bg-violet-400 disabled:opacity-50"
          >
            <Plus className="size-4" /> Create New Workflow
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {workflows.map((w) => (
            <div
              key={w.id}
              className="group relative flex flex-col rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-white/20 hover:bg-white/[0.05]"
            >
              <div className="mb-3 flex items-start justify-between">
                <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/30 to-fuchsia-500/20 text-violet-200">
                  <WorkflowIcon className="size-4" />
                </span>
                <div className="relative">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuOpenId((cur) => (cur === w.id ? null : w.id));
                    }}
                    className="flex size-7 items-center justify-center rounded-lg text-white/40 hover:bg-white/10 hover:text-white"
                  >
                    <MoreVertical className="size-4" />
                  </button>
                  {menuOpenId === w.id ? (
                    <div
                      className="absolute right-0 top-8 z-10 w-36 overflow-hidden rounded-lg border border-white/10 bg-[#14161d] py-1 shadow-xl"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(w.id);
                          setRenameDraft(w.name);
                          setMenuOpenId(null);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-white/80 hover:bg-white/5"
                      >
                        <Pencil className="size-3.5" /> Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => doDelete(w.id)}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-red-300 hover:bg-white/5"
                      >
                        <Trash2 className="size-3.5" /> Delete
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>

              {renamingId === w.id ? (
                <div className="mb-1 flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                  <input
                    autoFocus
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void doRename(w.id);
                      if (e.key === "Escape") setRenamingId(null);
                    }}
                    className="h-8 min-w-0 flex-1 rounded-lg border border-white/20 bg-black/40 px-2 text-sm text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void doRename(w.id)}
                    className="flex size-8 items-center justify-center rounded-lg bg-violet-500 text-white"
                  >
                    <Check className="size-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => router.push(`/workflow/${w.id}`)}
                  className="mb-1 truncate text-left text-base font-medium text-white hover:text-violet-200"
                  title={w.name}
                >
                  {w.name}
                </button>
              )}

              <div className="mt-auto flex items-center justify-between pt-3">
                <span className="text-xs text-white/40">
                  {w.nodeCount} node{w.nodeCount === 1 ? "" : "s"} · {timeAgo(w.updatedAt)}
                </span>
                <StatusBadge status={w.latestStatus} />
              </div>

              <button
                type="button"
                onClick={() => router.push(`/workflow/${w.id}`)}
                className="mt-3 h-9 rounded-lg border border-white/10 bg-white/5 text-xs font-medium text-white/85 hover:bg-white/10"
              >
                Open
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
