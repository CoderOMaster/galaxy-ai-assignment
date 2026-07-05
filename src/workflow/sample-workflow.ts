import type { Edge } from "@xyflow/react";
import {
  DEFAULT_GEMINI_MODEL,
  NODE_SPECS,
  PY_NODE_TYPE,
  type NextflowNode,
  type NextflowNodeData,
  type NodeKind,
  type RequestField,
} from "./types";

export const EDGE_COLOR = "#8b5cf6"; // animated purple edges (Galaxy.ai style)

export function edgeStyle() {
  return { stroke: EDGE_COLOR, strokeWidth: 2 };
}

function py(
  id: string,
  kind: NodeKind,
  x: number,
  y: number,
  data: Partial<NextflowNodeData>
): NextflowNode {
  const spec = NODE_SPECS[kind];
  const base: NextflowNodeData = {
    kind,
    label: spec.title,
    inputs: {},
    connectedInputs: {},
    outputs: {},
    status: "idle",
  };
  return {
    id,
    type: PY_NODE_TYPE,
    position: { x, y },
    deletable: spec.deletable,
    data: { ...base, ...data },
  };
}

function edge(
  id: string,
  source: string,
  sourceHandle: string,
  target: string,
  targetHandle: string
): Edge {
  return {
    id,
    source,
    sourceHandle: `out:${sourceHandle}`,
    target,
    targetHandle: `in:${targetHandle}`,
    type: "default",
    animated: true,
    style: edgeStyle(),
  };
}

/**
 * A brand-new workflow opens with Request-Inputs + Response pre-placed
 * (and non-deletable). The user builds everything in between.
 */
export function createDefaultWorkflow(): { nodes: NextflowNode[]; edges: Edge[] } {
  const nodes: NextflowNode[] = [
    py("request-inputs", "request_inputs", 0, 120, {
      fields: [
        { id: "field_text", name: "text_field", type: "text_field", value: "" },
      ],
    }),
    py("response", "response", 720, 120, { collected: [] }),
  ];
  return { nodes, edges: [] };
}

/**
 * Required sample: "Product Marketing Kit Generator".
 * Request-Inputs (text + image) -> two Crop Image branches + a 3-stage Gemini
 * chain -> Response. Demonstrates parallel siblings and convergence.
 */
export function createSampleWorkflow(): { nodes: NextflowNode[]; edges: Edge[] } {
  const fields: RequestField[] = [
    {
      id: "field_text",
      name: "text_field",
      type: "text_field",
      value:
        "Product: Wireless Bluetooth Headphones. Features: Noise cancellation, 30-hour battery, foldable design.",
    },
    { id: "field_image", name: "image_field", type: "image_field", value: "" },
  ];

  const nodes: NextflowNode[] = [
    py("request-inputs", "request_inputs", -40, 200, { fields }),

    py("crop-1", "crop_image", 440, -120, {
      inputs: { x_percent: "20", y_percent: "20", width_percent: "60", height_percent: "60" },
    }),
    py("crop-2", "crop_image", 440, 240, {
      inputs: { x_percent: "0", y_percent: "0", width_percent: "100", height_percent: "50" },
    }),

    py("gemini-1", "gemini", 440, 620, {
      model: DEFAULT_GEMINI_MODEL,
      inputs: {
        system_prompt:
          "You are a marketing copywriter. Write a one-paragraph product description.",
      },
    }),
    py("gemini-2", "gemini", 900, 620, {
      model: DEFAULT_GEMINI_MODEL,
      inputs: {
        system_prompt:
          "Condense the following product description into a tweet-length hook (under 240 characters).",
      },
    }),
    py("gemini-final", "gemini", 1360, 240, {
      model: DEFAULT_GEMINI_MODEL,
      inputs: {
        system_prompt:
          "You are a social media manager. Combine the tweet hook and the two product crops into a final marketing post.",
      },
    }),

    py("response", "response", 1820, 240, { collected: [] }),
  ];

  const edges: Edge[] = [
    // image_field fans out into both crop branches (parallel siblings)
    edge("e-img-crop1", "request-inputs", "field_image", "crop-1", "image_url"),
    edge("e-img-crop2", "request-inputs", "field_image", "crop-2", "image_url"),

    // text_field -> Gemini #1 prompt
    edge("e-text-g1", "request-inputs", "field_text", "gemini-1", "prompt"),

    // Gemini chain
    edge("e-g1-g2", "gemini-1", "response", "gemini-2", "prompt"),
    edge("e-g2-gf", "gemini-2", "response", "gemini-final", "prompt"),

    // Crops feed the final Gemini vision input
    edge("e-crop1-gf", "crop-1", "output", "gemini-final", "image"),
    edge("e-crop2-gf", "crop-2", "output", "gemini-final", "image"),

    // Response collects the final copy + the wide banner crop
    edge("e-gf-resp", "gemini-final", "response", "response", "result"),
    edge("e-crop2-resp", "crop-2", "output", "response", "result"),
  ];

  return { nodes, edges };
}
