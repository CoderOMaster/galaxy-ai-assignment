import type { Node, Edge } from "@xyflow/react";

/**
 * "Py" — Galaxy.ai LLM-workflow clone.
 * Exactly four node types exist (spec):
 *  - request_inputs : pre-placed, non-deletable, dynamic fields (each with its own output handle)
 *  - crop_image     : added via + picker, FFmpeg crop (30s+ artificial delay)
 *  - gemini         : added via + picker, Gemini LLM (vision), inline Response
 *  - response       : pre-placed, non-deletable, collects the final workflow output(s)
 */
export type NodeKind = "request_inputs" | "crop_image" | "gemini" | "response";

export type ValueType =
  | "text"
  | "image_url"
  | "video_url"
  | "audio_url"
  | "file_url"
  | "number"
  | "any";

export type HandleSpec = {
  id: string;
  label: string;
  valueType: ValueType;
  required?: boolean;
  multiple?: boolean;
};

export type NodeCategory = "Recent" | "Image" | "Video" | "Audio" | "Others";

export type NodeSpec = {
  kind: NodeKind;
  title: string;
  category: NodeCategory;
  /** Can the user add this node via the + picker? (Request-Inputs/Response are pre-placed only) */
  addable: boolean;
  /** Can the user delete this node? (Request-Inputs/Response are exempt) */
  deletable: boolean;
  inputs: HandleSpec[];
  /** Static outputs. request_inputs has dynamic outputs derived from its fields. */
  outputs: HandleSpec[];
};

/** Request-Inputs field definitions. */
export type RequestFieldType = "text_field" | "image_field";

export type RequestField = {
  id: string;
  name: string;
  type: RequestFieldType;
  /** text content, or (for image_field) the uploaded Transloadit URL */
  value: string;
  status?: "idle" | "uploading" | "error";
  error?: string;
};

// `value` is the real Gemini API model id; `label` is the display name.
export const GEMINI_MODELS: Array<{ label: string; value: string }> = [
  { label: "Gemini 2.5 Flash", value: "gemini-2.5-flash" },
  { label: "Gemini 2.5 Pro", value: "gemini-2.5-pro" },
  { label: "Gemini 3.1 Pro", value: "gemini-3.1-pro-preview" },
  { label: "Gemini 2.5 Flash-Lite", value: "gemini-2.5-flash-lite" },
];

// Cheap default for execution (the header still offers Gemini 3.1 Pro to match the reference).
export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

export const NODE_SPECS: Record<NodeKind, NodeSpec> = {
  request_inputs: {
    kind: "request_inputs",
    title: "Request Inputs",
    category: "Others",
    addable: false,
    deletable: false,
    inputs: [],
    outputs: [], // dynamic — see getNodeOutputHandles()
  },
  crop_image: {
    kind: "crop_image",
    title: "Crop Image",
    category: "Image",
    addable: true,
    deletable: true,
    inputs: [
      { id: "image_url", label: "Input Image", valueType: "image_url", required: true },
      { id: "x_percent", label: "X Position (%)", valueType: "number" },
      { id: "y_percent", label: "Y Position (%)", valueType: "number" },
      { id: "width_percent", label: "Width (%)", valueType: "number" },
      { id: "height_percent", label: "Height (%)", valueType: "number" },
    ],
    outputs: [{ id: "output", label: "Output Image", valueType: "image_url" }],
  },
  gemini: {
    kind: "gemini",
    title: "Gemini 3.1 Pro",
    category: "Others",
    addable: true,
    deletable: true,
    inputs: [
      { id: "prompt", label: "Prompt", valueType: "text", required: true },
      { id: "system_prompt", label: "System Prompt", valueType: "text" },
      { id: "image", label: "Image (Vision)", valueType: "image_url", multiple: true },
      { id: "video", label: "Video", valueType: "video_url", multiple: true },
      { id: "audio", label: "Audio", valueType: "audio_url", multiple: true },
      { id: "file", label: "File", valueType: "file_url", multiple: true },
    ],
    outputs: [{ id: "response", label: "Response", valueType: "text" }],
  },
  response: {
    kind: "response",
    title: "Response",
    category: "Others",
    addable: false,
    deletable: false,
    inputs: [{ id: "result", label: "result", valueType: "any", multiple: true }],
    outputs: [],
  },
};

export type NodeInputValues = Record<string, string>;
export type NodeOutputValues = Record<string, string>;

/** A single result collected by the Response node. */
export type CollectedResult = {
  nodeId: string;
  label: string;
  valueType: ValueType;
  value: string;
};

export type NextflowNodeData = {
  kind: NodeKind;
  label: string;
  inputs: NodeInputValues;
  connectedInputs: Record<string, boolean>;
  outputs: NodeOutputValues;

  /** request_inputs only */
  fields?: RequestField[];

  /** gemini only */
  model?: string;
  settings?: { temperature?: number; maxOutputTokens?: number };
  settingsOpen?: boolean;

  /** response only — the collected final outputs for display/export */
  collected?: CollectedResult[];

  status?: "idle" | "running" | "success" | "error";
  errorMessage?: string;
};

export type NextflowNode = Node<NextflowNodeData>;
export type NextflowEdge = Edge;

export const PY_NODE_TYPE = "pyNode" as const;

/**
 * Resolve the output handles for a node. request_inputs derives one output
 * handle per configured field; every other node uses its static spec.
 */
export function getNodeOutputHandles(data: NextflowNodeData): HandleSpec[] {
  if (data.kind === "request_inputs") {
    return (data.fields ?? []).map((f) => ({
      id: f.id,
      label: f.name,
      valueType: f.type === "image_field" ? ("image_url" as const) : ("text" as const),
    }));
  }
  return NODE_SPECS[data.kind].outputs;
}

export function getNodeInputHandles(data: NextflowNodeData): HandleSpec[] {
  return NODE_SPECS[data.kind].inputs;
}
