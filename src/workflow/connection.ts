import type { Connection, Edge, Node } from "@xyflow/react";
import {
  getNodeInputHandles,
  getNodeOutputHandles,
  type NextflowNodeData,
  type ValueType,
} from "./types";

/**
 * Handle id convention:
 *   input handles  -> `in:<handleId>`
 *   output handles -> `out:<handleId>`  (for request_inputs, <handleId> is the field id)
 */
function parseHandleId(handleId: string | null | undefined) {
  if (!handleId) return null;
  const idx = handleId.indexOf(":");
  if (idx < 0) return null;
  const dir = handleId.slice(0, idx);
  const handle = handleId.slice(idx + 1);
  if (dir !== "in" && dir !== "out") return null;
  if (!handle) return null;
  return { dir: dir as "in" | "out", handle };
}

function findValueType(
  node: Node<NextflowNodeData>,
  dir: "in" | "out",
  handle: string
): ValueType | null {
  const list = dir === "in" ? getNodeInputHandles(node.data) : getNodeOutputHandles(node.data);
  return list.find((h) => h.id === handle)?.valueType ?? null;
}

/** `any` acts as a wildcard on either side (used by the Response node's `result` input). */
function typesCompatible(source: ValueType, target: ValueType): boolean {
  if (source === "any" || target === "any") return true;
  return source === target;
}

export function isValidTypedConnection(args: {
  connection: Connection;
  nodes: Node<NextflowNodeData>[];
  edges: Edge[];
}): boolean {
  const { connection, nodes, edges } = args;
  if (!connection.source || !connection.target) return false;
  if (connection.source === connection.target) return false;

  const source = nodes.find((n) => n.id === connection.source);
  const target = nodes.find((n) => n.id === connection.target);
  if (!source || !target) return false;

  const s = parseHandleId(connection.sourceHandle);
  const t = parseHandleId(connection.targetHandle);
  if (!s || !t) return false;
  if (s.dir !== "out" || t.dir !== "in") return false;

  const sourceType = findValueType(source, "out", s.handle);
  const targetType = findValueType(target, "in", t.handle);
  if (!sourceType || !targetType) return false;

  // Type-safe connections
  if (!typesCompatible(sourceType, targetType)) return false;

  // DAG-only: reject cycles
  if (wouldCreateCycle({ edges, sourceId: connection.source, targetId: connection.target })) {
    return false;
  }

  // Single-connection inputs unless the handle is marked `multiple`
  const inputSpec = getNodeInputHandles(target.data).find((h) => h.id === t.handle);
  if (!inputSpec) return false;
  const alreadyConnected = edges.some(
    (e) => e.target === target.id && e.targetHandle === connection.targetHandle
  );
  if (alreadyConnected && !inputSpec.multiple) return false;

  // Disallow exact duplicate edges
  const duplicate = edges.some(
    (e) =>
      e.source === connection.source &&
      e.target === connection.target &&
      e.sourceHandle === connection.sourceHandle &&
      e.targetHandle === connection.targetHandle
  );
  if (duplicate) return false;

  return true;
}

export function wouldCreateCycle(args: { edges: Edge[]; sourceId: string; targetId: string }) {
  const { edges, sourceId, targetId } = args;
  // Adding sourceId -> targetId creates a cycle iff sourceId is reachable from targetId.
  const adjacency = new Map<string, Set<string>>();
  for (const e of edges) {
    if (!e.source || !e.target) continue;
    if (!adjacency.has(e.source)) adjacency.set(e.source, new Set());
    adjacency.get(e.source)!.add(e.target);
  }
  if (!adjacency.has(sourceId)) adjacency.set(sourceId, new Set());
  adjacency.get(sourceId)!.add(targetId);

  const visited = new Set<string>();
  const stack: string[] = [targetId];
  while (stack.length) {
    const cur = stack.pop()!;
    if (cur === sourceId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const next = adjacency.get(cur);
    if (!next) continue;
    for (const n of next) stack.push(n);
  }
  return false;
}
