import { z } from "zod";

export const nodeKindSchema = z.enum([
  "request_inputs",
  "crop_image",
  "gemini",
  "response",
]);

export const graphSchema = z.object({
  nodes: z.array(z.any()),
  edges: z.array(z.any()),
});

export const createWorkflowSchema = z.object({
  name: z.string().min(1).max(120),
  /** Optional starter graph; if omitted the server seeds the two pre-placed nodes. */
  graph: graphSchema.optional(),
});

export const updateWorkflowSchema = z
  .object({
    name: z.string().min(1).max(120).optional(),
    graph: graphSchema.optional(),
  })
  .refine((v) => v.name !== undefined || v.graph !== undefined, {
    message: "Provide at least one of name or graph",
  });

export const runScopeSchema = z.enum(["FULL", "PARTIAL", "SINGLE"]);

export const createRunSchema = z.object({
  workflowId: z.string().min(1),
  scope: runScopeSchema,
  nodeIds: z.array(z.string()).optional(), // for PARTIAL or SINGLE
});
