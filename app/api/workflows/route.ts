import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/src/lib/prisma";
import { createWorkflowSchema } from "@/src/workflow/schema";
import { createDefaultWorkflow, createSampleWorkflow } from "@/src/workflow/sample-workflow";

function asJson(value: unknown) {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

/** GET /api/workflows — list the signed-in user's workflows (with latest run status). */
export async function GET() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let workflows = await prisma.workflow.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    include: { runs: { orderBy: { startedAt: "desc" }, take: 1, select: { status: true } } },
  });

  // Seed the required sample workflow for brand-new users so the submission ships with it.
  if (workflows.length === 0) {
    await prisma.workflow.create({
      data: {
        userId,
        name: "Product Marketing Kit Generator",
        graph: asJson(createSampleWorkflow()),
      },
    });
    workflows = await prisma.workflow.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      include: { runs: { orderBy: { startedAt: "desc" }, take: 1, select: { status: true } } },
    });
  }

  const items = workflows.map((w) => ({
    id: w.id,
    name: w.name,
    updatedAt: w.updatedAt,
    createdAt: w.createdAt,
    nodeCount: Array.isArray((w.graph as { nodes?: unknown[] })?.nodes)
      ? (w.graph as { nodes: unknown[] }).nodes.length
      : 0,
    latestStatus: w.runs[0]?.status ?? null,
  }));

  return NextResponse.json({ workflows: items });
}

/** POST /api/workflows — create a new (blank) workflow with the two pre-placed nodes. */
export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const parsed = createWorkflowSchema.safeParse(body ?? {});
  const name = parsed.success && parsed.data.name ? parsed.data.name : "Untitled workflow";
  const graph = parsed.success && parsed.data.graph ? parsed.data.graph : createDefaultWorkflow();

  const workflow = await prisma.workflow.create({
    data: { userId, name, graph: asJson(graph) },
  });

  return NextResponse.json({ workflow });
}
