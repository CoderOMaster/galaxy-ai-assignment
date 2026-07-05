import { task, logger, batch } from "@trigger.dev/sdk";
import { z } from "zod";
import { prisma } from "@/src/lib/prisma";
import { runGemini } from "./llm";
import { cropImage } from "./crop-image";

type GraphNode = { id: string; data?: any };
type GraphEdge = {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
};

function nowMs() {
  return Date.now();
}

function handleKey(handle: string | undefined) {
  const raw = handle ?? "";
  const idx = raw.indexOf(":");
  return idx < 0 ? raw : raw.slice(idx + 1);
}

function nodeKind(node: GraphNode): string {
  return node?.data?.kind ?? "unknown";
}

function manualInput(node: GraphNode, inputId: string): string {
  return node?.data?.inputs?.[inputId] ?? "";
}

function setNodeRun(nodeRuns: any, nodeId: string, patch: Record<string, any>) {
  nodeRuns.nodes = nodeRuns.nodes ?? {};
  nodeRuns.nodes[nodeId] = { ...(nodeRuns.nodes[nodeId] ?? {}), ...patch };
}

/** Resolve the string value(s) produced by upstream nodes for a given input handle. */
function resolveIncoming(args: {
  nodeId: string;
  inputId: string;
  edges: GraphEdge[];
  outputsByNode: Record<string, any>;
}): string[] {
  const { nodeId, inputId, edges, outputsByNode } = args;
  return edges
    .filter((e) => e.target === nodeId && handleKey(e.targetHandle) === inputId)
    .map((e) => outputsByNode[e.source]?.outputs?.[handleKey(e.sourceHandle)])
    .filter((v): v is string => typeof v === "string" && v.length > 0);
}

function labelForNode(node: GraphNode): string {
  const kind = nodeKind(node);
  if (kind === "gemini") return `Gemini (${node?.data?.model ?? "3.1-pro"})`;
  if (kind === "crop_image") return "Crop Image";
  if (kind === "request_inputs") return "Request-Inputs";
  if (kind === "response") return "Response";
  return kind;
}

function sourceValueType(node: GraphNode | undefined, handle: string): "text" | "image_url" | "video_url" {
  if (!node) return "text";
  const kind = nodeKind(node);
  if (kind === "crop_image") return "image_url";
  if (kind === "gemini") return "text";
  if (kind === "request_inputs") {
    const field = (node.data?.fields ?? []).find((f: any) => f.id === handle);
    return field?.type === "image_field" ? "image_url" : "text";
  }
  return "text";
}

export const orchestrateWorkflowRun = task({
  id: "workflow.run.orchestrate",
  run: async (payload: unknown) => {
    const schema = z.object({ runId: z.string().min(1) });
    const { runId } = schema.parse(payload);

    const run = await prisma.workflowRun.findUnique({ where: { id: runId } });
    if (!run) throw new Error(`Run not found: ${runId}`);
    const workflow = await prisma.workflow.findUnique({ where: { id: run.workflowId } });
    if (!workflow) throw new Error(`Workflow not found: ${run.workflowId}`);

    const graph = workflow.graph as any;
    const nodesArr = (graph?.nodes ?? []) as GraphNode[];
    const edgesArr = (graph?.edges ?? []) as GraphEdge[];
    const nodes = new Map(nodesArr.map((n) => [n.id, n]));

    const plan = (run.nodeRuns as any)?.plan;
    const layers: string[][] = plan?.layers ?? [];
    const effective: string[] = Array.isArray(plan?.effectiveNodeIds)
      ? plan.effectiveNodeIds
      : layers.flat();
    if (effective.length === 0) throw new Error("Run plan has no nodes to execute");

    const effSet = new Set(effective);
    const deps = new Map<string, Set<string>>();
    for (const id of effective) deps.set(id, new Set());
    for (const e of edgesArr) {
      if (!effSet.has(e.source) || !effSet.has(e.target) || e.source === e.target) continue;
      deps.get(e.target)!.add(e.source);
    }

    const startedAtMs = nowMs();
    const nodeRuns = (run.nodeRuns as any) ?? { plan, nodes: {} };
    nodeRuns.nodes = nodeRuns.nodes ?? {};
    const outputsByNode: Record<string, any> = {};
    const resolved = new Map<string, "success" | "failed" | "skipped">();
    const startTimes = new Map<string, number>();

    const persist = async () => {
      await prisma.workflowRun.update({ where: { id: runId }, data: { nodeRuns } });
    };

    const readyNodes = () =>
      effective.filter(
        (id) => !resolved.has(id) && [...deps.get(id)!].every((d) => resolved.has(d))
      );

    const depFailed = (id: string) => [...deps.get(id)!].some((d) => resolved.get(d) !== "success");

    // Resolve all currently-ready local (request_inputs/response) and skipped nodes.
    // Locals are instant, so this cascades until only executable nodes remain ready.
    const resolveLocalsAndSkips = async () => {
      let progressed = true;
      while (progressed) {
        progressed = false;
        for (const id of readyNodes()) {
          const node = nodes.get(id)!;
          const kind = nodeKind(node);
          const t0 = nowMs();

          if (depFailed(id)) {
            setNodeRun(nodeRuns, id, {
              status: "skipped",
              error: "Skipped — an upstream dependency did not succeed",
              finishedAt: new Date().toISOString(),
            });
            resolved.set(id, "skipped");
            progressed = true;
            continue;
          }

          if (kind === "request_inputs") {
            const outputs: Record<string, string> = {};
            for (const field of node.data?.fields ?? []) outputs[field.id] = field.value ?? "";
            outputsByNode[id] = { outputs };
            setNodeRun(nodeRuns, id, {
              status: "success",
              durationMs: nowMs() - t0,
              outputs,
              finishedAt: new Date().toISOString(),
            });
            resolved.set(id, "success");
            progressed = true;
          } else if (kind === "response") {
            const incoming = edgesArr.filter(
              (e) => e.target === id && handleKey(e.targetHandle) === "result"
            );
            const collected = incoming
              .map((e) => {
                const value = outputsByNode[e.source]?.outputs?.[handleKey(e.sourceHandle)];
                if (typeof value !== "string" || value.length === 0) return null;
                const src = nodes.get(e.source);
                return {
                  nodeId: e.source,
                  label: labelForNode(src ?? { id: e.source }),
                  valueType: sourceValueType(src, handleKey(e.sourceHandle)),
                  value,
                };
              })
              .filter(Boolean);
            const outputs = { result: (collected as any[]).map((c) => c.value).join("\n\n") };
            outputsByNode[id] = { outputs };
            setNodeRun(nodeRuns, id, {
              status: "success",
              durationMs: nowMs() - t0,
              outputs,
              collected,
              finishedAt: new Date().toISOString(),
            });
            resolved.set(id, "success");
            progressed = true;
          }
        }
        if (progressed) await persist();
      }
    };

    // Build the child-task batch item for an executable node (throws on missing required input).
    const buildExecItem = (id: string) => {
      const node = nodes.get(id)!;
      const kind = nodeKind(node);
      if (kind === "crop_image") {
        const image =
          resolveIncoming({ nodeId: id, inputId: "image_url", edges: edgesArr, outputsByNode })[0] ??
          manualInput(node, "image_url");
        if (!image) throw new Error("Missing input image");
        const payload = {
          imageUrl: image,
          xPercent: Number(manualInput(node, "x_percent") || "0"),
          yPercent: Number(manualInput(node, "y_percent") || "0"),
          widthPercent: Number(manualInput(node, "width_percent") || "100"),
          heightPercent: Number(manualInput(node, "height_percent") || "100"),
        };
        return { item: { task: cropImage, payload }, inputs: payload };
      }
      if (kind === "gemini") {
        const prompt =
          resolveIncoming({ nodeId: id, inputId: "prompt", edges: edgesArr, outputsByNode })[0] ??
          manualInput(node, "prompt");
        if (!prompt) throw new Error("Missing prompt");
        const systemPrompt =
          (resolveIncoming({ nodeId: id, inputId: "system_prompt", edges: edgesArr, outputsByNode })[0] ??
            manualInput(node, "system_prompt")) ||
          undefined;
        const imageUrls = resolveIncoming({ nodeId: id, inputId: "image", edges: edgesArr, outputsByNode });
        const payload = {
          model: node.data?.model || "gemini-3.1-pro",
          systemPrompt: systemPrompt || undefined,
          prompt,
          imageUrls,
          temperature: node.data?.settings?.temperature,
          maxOutputTokens: node.data?.settings?.maxOutputTokens,
        };
        return { item: { task: runGemini, payload }, inputs: { ...payload } };
      }
      throw new Error(`Unsupported node kind: ${kind}`);
    };

    logger.info("Starting wave-based orchestration", { runId, nodeCount: effective.length });

    try {
      while (resolved.size < effective.length) {
        await resolveLocalsAndSkips();

        const wave = readyNodes(); // only executable nodes remain ready here
        if (wave.length === 0) break;

        const items: any[] = [];
        const waveNodeIds: string[] = [];
        const waveInputs: Record<string, any> = {};

        for (const id of wave) {
          try {
            const { item, inputs } = buildExecItem(id);
            items.push(item);
            waveNodeIds.push(id);
            waveInputs[id] = inputs;
            startTimes.set(id, nowMs());
            setNodeRun(nodeRuns, id, { status: "running", startedAt: new Date().toISOString() });
          } catch (err) {
            setNodeRun(nodeRuns, id, {
              status: "failed",
              error: err instanceof Error ? err.message : "Failed to build task input",
              finishedAt: new Date().toISOString(),
            });
            resolved.set(id, "failed");
          }
        }

        if (items.length === 0) {
          await persist();
          continue;
        }

        // Show all sibling nodes as running simultaneously (pulsating glow), then run them
        // in parallel under a SINGLE wait (v4 disallows concurrent waits in one run).
        await persist();
        const result = (await batch.triggerByTaskAndWait(items as any)) as unknown as {
          runs: Array<{ ok: boolean; output?: any; error?: unknown }>;
        };

        result.runs.forEach((r, i) => {
          const id = waveNodeIds[i];
          const node = nodes.get(id)!;
          const durationMs = nowMs() - (startTimes.get(id) ?? nowMs());
          if (r.ok && r.output?.ok) {
            const outputs =
              nodeKind(node) === "crop_image"
                ? { output: r.output.imageUrl }
                : { response: r.output.text };
            outputsByNode[id] = { outputs };
            setNodeRun(nodeRuns, id, {
              status: "success",
              durationMs,
              inputs: waveInputs[id],
              outputs,
              finishedAt: new Date().toISOString(),
            });
            resolved.set(id, "success");
          } else {
            const error =
              r.error instanceof Error
                ? r.error.message
                : typeof r.error === "string"
                  ? r.error
                  : `${labelForNode(node)} task failed`;
            setNodeRun(nodeRuns, id, {
              status: "failed",
              durationMs,
              error,
              finishedAt: new Date().toISOString(),
            });
            resolved.set(id, "failed");
          }
        });

        await persist();
      }

      const statuses = Object.values(nodeRuns.nodes ?? {}) as Array<{ status?: string }>;
      const anyBad = statuses.some((n) => n.status === "failed" || n.status === "skipped");
      await prisma.workflowRun.update({
        where: { id: runId },
        data: {
          status: anyBad ? "PARTIAL" : "SUCCESS",
          finishedAt: new Date(),
          durationMs: nowMs() - startedAtMs,
          nodeRuns,
        },
      });
      logger.info("Orchestration complete", { runId, status: anyBad ? "PARTIAL" : "SUCCESS" });
      return { ok: true as const, runId };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unknown error";
      await prisma.workflowRun.update({
        where: { id: runId },
        data: {
          status: "FAILED",
          finishedAt: new Date(),
          durationMs: nowMs() - startedAtMs,
          errorMessage: message,
          nodeRuns,
        },
      });
      logger.error("Orchestration failed", { runId, message });
      throw e;
    }
  },
});
