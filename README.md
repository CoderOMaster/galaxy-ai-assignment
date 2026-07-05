# Py — Galaxy.ai Workflow Builder Clone

A pixel-inspired clone of the [Galaxy.ai](https://galaxy.ai) workflow builder, focused
exclusively on LLM workflows. Build node graphs on a React Flow canvas, wire typed
connections, and execute every node as a Trigger.dev task with Google Gemini.

## Pages

1. **Clerk Sign-In / Sign-Up** — the only auth entry point. Unauthenticated traffic is
   redirected straight to Clerk (no marketing/landing page).
2. **Dashboard** (`/dashboard`) — lists the signed-in user's workflows with name,
   last-edited time and latest-run status. Create / open / rename / delete + empty state.
3. **Workflow Canvas** (`/workflow/[id]`) — the builder: canvas + bottom `+` picker +
   right-hand run history panel.

## The 4 node types

| Node | How it's added | Notes |
|------|----------------|-------|
| **Request-Inputs** | pre-placed, non-deletable | `+` adds `text_field` (textarea) or `image_field` (Transloadit upload). Each field has its own typed output handle. |
| **Crop Image** | `+` picker | Inputs: Input Image + X/Y/W/H (%). FFmpeg via Trigger.dev. **Mandatory 30s+ artificial delay.** |
| **Gemini 3.1 Pro** | `+` picker | Model selector, Prompt/System/Image(Vision)/Video/Audio/File inputs + Settings. Inline Response. |
| **Response** | pre-placed, non-deletable | Single `result` input; collects final workflow output(s). No output handle. |

## Features

- Bottom-center `+` picker (Recent / Image / Video / Audio / Others) — Crop Image + Gemini functional.
- Animated purple edges, dot-grid background, MiniMap, pan/zoom/fit-view, undo/redo.
- Type-safe connections (image ↛ text, etc.), connected inputs greyed out, DAG-only (cycles rejected).
- Selective execution: single node / multi-select / full workflow — each creates a history entry.
- **Parallel, event-driven execution**: a node starts the instant its own dependencies finish;
  it never blocks on unrelated siblings. Running nodes show a pulsating glow.
- Workflow history with per-node expand (status, duration, output, error).
- Export / Import workflows as JSON.
- Everything persisted to PostgreSQL (Neon) via Prisma.

## Tech stack

Next.js (App Router) · TypeScript (strict) · PostgreSQL (Neon) · Prisma · Clerk ·
React Flow (`@xyflow/react`) · Trigger.dev · Transloadit · FFmpeg (`ffmpeg-static`) ·
Tailwind · Zustand · Zod · `@google/generative-ai` · Lucide React.

## Architecture

- `src/workflow/` — node specs & typed handles (`types.ts`), Zod schemas, connection
  validation (`connection.ts`), DAG + run planner (`dag.ts`, `planner.ts`), sample graphs.
- `src/stores/workflow-store.ts` — Zustand store (graph editing, undo/redo, field
  management, save/load, runs).
- `app/workflow/` — canvas UI, node components, bottom `+` picker.
- `app/api/workflows` + `app/api/workflows/[id]` — CRUD (Zod-validated).
- `app/api/runs` — create/list runs; triggers the orchestrator task.
- `trigger/tasks/` — `orchestrate-run` (event-driven scheduler), `crop-image`
  (FFmpeg + 30s delay), `llm` (Gemini vision). Request-Inputs & Response resolve locally.

## Setup

```bash
npm install
cp .env.example .env.local        # fill in your keys (also mirror into .env for Trigger.dev CLI)
npm run prisma:generate
npm run prisma:migrate            # apply schema to your Neon database
npm run dev                       # Next.js
npx trigger.dev@latest dev        # Trigger.dev workers (separate terminal)
```

See `.env.example` for the full list of required environment variables. Update the
`project` ref in `trigger.config.ts` to your Trigger.dev project, and set your LinkedIn
URL in `app/init-log.tsx`.

## Required sample workflow

New users are seeded with **"Product Marketing Kit Generator"**: Request-Inputs
(text + image) → two Crop Image branches + a 3-stage Gemini chain → Response.

## Deployment

Deploy the Next.js app to Vercel and the tasks to Trigger.dev (`npx trigger.dev deploy`).
