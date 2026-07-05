"use client";

import React, { useRef, useState } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  ChevronDown,
  ChevronRight,
  Crop,
  ImagePlus,
  Info,
  MoreHorizontal,
  Play,
  Plus,
  RotateCw,
  Sparkles,
  Target,
  Trash2,
  Type,
  Braces,
} from "lucide-react";
import { useWorkflowStore } from "@/src/stores/workflow-store";
import {
  GEMINI_MODELS,
  NODE_SPECS,
  getNodeInputHandles,
  getNodeOutputHandles,
  type HandleSpec,
  type NextflowNode,
} from "../types";

const ACCEPTED_IMAGE_TYPES = "image/png,image/jpeg,image/jpg,image/webp,image/gif";

// Galaxy.ai-style colored handle dots by value type.
const HANDLE_COLORS: Record<string, string> = {
  text: "#f59e0b", // orange
  image_url: "#3b82f6", // blue
  video_url: "#8b5cf6", // purple
  audio_url: "#ec4899", // pink
  file_url: "#06b6d4", // cyan
  number: "#ec4899", // pink
  any: "#22c55e", // green
};

function dotStyle(valueType: string): React.CSSProperties {
  return {
    position: "absolute",
    top: "50%",
    transform: "translateY(-50%)",
    width: 12,
    height: 12,
    background: "#fff",
    border: `3px solid ${HANDLE_COLORS[valueType] ?? "#9ca3af"}`,
    boxShadow: "0 1px 2px rgba(0,0,0,0.12)",
  };
}

function InHandle({ h }: { h: HandleSpec }) {
  return (
    <Handle
      type="target"
      position={Position.Left}
      id={`in:${h.id}`}
      style={{ ...dotStyle(h.valueType), left: -20 }}
    />
  );
}

function OutHandle({ h }: { h: HandleSpec }) {
  return (
    <Handle
      type="source"
      position={Position.Right}
      id={`out:${h.id}`}
      style={{ ...dotStyle(h.valueType), right: -20 }}
    />
  );
}

/* ---------- light form controls ---------- */

function Textarea(props: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  placeholder?: string;
  rows?: number;
}) {
  return (
    <textarea
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
      disabled={props.disabled}
      placeholder={props.placeholder}
      rows={props.rows ?? 3}
      className={[
        "nodrag w-full resize-y rounded-lg border px-2.5 py-2 text-xs leading-5 outline-none transition",
        "placeholder:text-gray-400",
        props.disabled
          ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400"
          : "border-gray-200 bg-gray-50 text-gray-800 focus:border-violet-400 focus:bg-white",
      ].join(" ")}
    />
  );
}

function NumberInput(props: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <input
      type="number"
      min={0}
      max={100}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
      disabled={props.disabled}
      className={[
        "nodrag h-8 w-full rounded-lg border px-2.5 text-xs outline-none transition",
        props.disabled
          ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400"
          : "border-gray-200 bg-gray-50 text-gray-800 focus:border-violet-400 focus:bg-white",
      ].join(" ")}
    />
  );
}

function TextInput(props: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <input
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
      disabled={props.disabled}
      placeholder={props.placeholder}
      className={[
        "nodrag h-8 w-full rounded-lg border px-2.5 text-xs outline-none transition",
        "placeholder:text-gray-400",
        props.disabled
          ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400"
          : "border-gray-200 bg-gray-50 text-gray-800 focus:border-violet-400 focus:bg-white",
      ].join(" ")}
    />
  );
}

function FieldLabel(props: { children: React.ReactNode; required?: boolean; connected?: boolean; right?: React.ReactNode }) {
  return (
    <div className="mb-1 flex items-center gap-1.5">
      <span className="text-[11px] font-medium text-gray-600">{props.children}</span>
      {props.required ? <span className="text-[11px] text-red-500">*</span> : null}
      {props.connected ? (
        <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[9px] font-medium text-violet-600">
          connected
        </span>
      ) : null}
      {props.right ? <span className="ml-auto">{props.right}</span> : null}
    </div>
  );
}

function InputRow(props: { h: HandleSpec; children?: React.ReactNode; connected?: boolean }) {
  return (
    <div className="relative">
      <InHandle h={props.h} />
      <FieldLabel required={props.h.required} connected={props.connected}>
        {props.h.label}
      </FieldLabel>
      {props.children}
    </div>
  );
}

function OutputRow({ h }: { h: HandleSpec }) {
  return (
    <div className="relative py-1">
      <OutHandle h={h} />
      <div className="text-right text-[11px] font-medium text-gray-600">{h.label}</div>
    </div>
  );
}

/* ---------- node header ---------- */

function HeaderIconBtn(props: { title: string; onClick?: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={props.title}
      onClick={props.onClick}
      className="nodrag flex size-6 items-center justify-center rounded-md text-gray-400 transition hover:bg-gray-100 hover:text-gray-600"
    >
      {props.children}
    </button>
  );
}

/* ---------- Request Inputs ---------- */

function RequestInputsBody({ id, data }: { id: string; data: NextflowNode["data"] }) {
  const addField = useWorkflowStore((s) => s.addField);
  const renameField = useWorkflowStore((s) => s.renameField);
  const updateFieldValue = useWorkflowStore((s) => s.updateFieldValue);
  const removeField = useWorkflowStore((s) => s.removeField);
  const uploadImageToField = useWorkflowStore((s) => s.uploadImageToField);
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const fields = data.fields ?? [];

  return (
    <>
      {fields.length === 0 ? (
        <div className="rounded-lg border border-dashed border-gray-200 px-3 py-4 text-center text-[11px] text-gray-400">
          Add a field to expose an input to your workflow.
        </div>
      ) : null}

      {fields.map((field) => (
        <div key={field.id} className="relative rounded-xl border border-gray-200 bg-gray-50 p-2.5">
          <OutHandle h={{ id: field.id, label: field.name, valueType: field.type === "image_field" ? "image_url" : "text" }} />
          <div className="mb-2 flex items-center gap-1.5">
            <span className="flex size-5 items-center justify-center rounded bg-white text-gray-500 shadow-sm">
              {field.type === "image_field" ? <ImagePlus className="size-3" /> : <Type className="size-3" />}
            </span>
            <input
              value={field.name}
              onChange={(e) => renameField(id, field.id, e.target.value)}
              className="nodrag h-6 min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 text-xs font-semibold text-gray-800 outline-none hover:border-gray-200 focus:border-violet-400"
            />
            <button
              type="button"
              onClick={() => removeField(id, field.id)}
              className="nodrag flex size-6 items-center justify-center rounded text-gray-400 hover:bg-red-50 hover:text-red-500"
              title="Remove field"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>

          {field.type === "text_field" ? (
            <Textarea value={field.value} onChange={(v) => updateFieldValue(id, field.id, v)} placeholder="Enter text value..." />
          ) : (
            <div className="grid gap-2">
              <input
                ref={(el) => {
                  fileRefs.current[field.id] = el;
                }}
                type="file"
                accept={ACCEPTED_IMAGE_TYPES}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadImageToField(id, field.id, file);
                  e.target.value = "";
                }}
              />
              {field.value ? (
                <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={field.value} alt={field.name} className="max-h-40 w-full object-cover" />
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => fileRefs.current[field.id]?.click()}
                className="nodrag flex h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white text-[11px] font-medium text-gray-600 hover:bg-gray-50"
              >
                <ImagePlus className="size-3.5" />
                {field.status === "uploading" ? "Uploading..." : field.value ? "Replace image" : "Upload Image"}
              </button>
              {field.error ? <div className="text-[10px] text-red-500">{field.error}</div> : null}
            </div>
          )}
        </div>
      ))}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => addField(id, "text_field")}
          className="nodrag flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white text-[11px] font-medium text-gray-600 hover:bg-gray-50"
        >
          <Plus className="size-3.5" /> Text
        </button>
        <button
          type="button"
          onClick={() => addField(id, "image_field")}
          className="nodrag flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white text-[11px] font-medium text-gray-600 hover:bg-gray-50"
        >
          <Plus className="size-3.5" /> Image
        </button>
      </div>
    </>
  );
}

/* ---------- Crop Image ---------- */

function CropBody({ id, data }: { id: string; data: NextflowNode["data"] }) {
  const updateNodeInput = useWorkflowStore((s) => s.updateNodeInput);
  const inputs = getNodeInputHandles(data);
  const outputs = getNodeOutputHandles(data);
  const imageHandle = inputs[0];
  const numberHandles = inputs.slice(1);

  return (
    <>
      <InputRow h={imageHandle} connected={!!data.connectedInputs[imageHandle.id]}>
        <TextInput
          value={data.inputs[imageHandle.id] ?? ""}
          onChange={(v) => updateNodeInput(id, imageHandle.id, v)}
          disabled={!!data.connectedInputs[imageHandle.id]}
          placeholder="Connect an image, or paste a URL"
        />
      </InputRow>

      <div className="grid grid-cols-2 gap-x-3 gap-y-2">
        {numberHandles.map((h) => (
          <InputRow key={h.id} h={h} connected={!!data.connectedInputs[h.id]}>
            <NumberInput
              value={data.inputs[h.id] ?? "0"}
              onChange={(v) => updateNodeInput(id, h.id, v)}
              disabled={!!data.connectedInputs[h.id]}
            />
          </InputRow>
        ))}
      </div>

      <OutputSection label={outputs[0].label} handle={outputs[0]}>
        {data.outputs.output ? (
          <div className="overflow-hidden rounded-lg border border-gray-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={data.outputs.output} alt="Cropped output" className="max-h-40 w-full object-cover" />
          </div>
        ) : (
          <NoOutput running={data.status === "running"} />
        )}
      </OutputSection>
    </>
  );
}

/* ---------- Gemini ---------- */

function GeminiBody({ id, data }: { id: string; data: NextflowNode["data"] }) {
  const updateNodeInput = useWorkflowStore((s) => s.updateNodeInput);
  const toggleGeminiSettings = useWorkflowStore((s) => s.toggleGeminiSettings);
  const updateGeminiSetting = useWorkflowStore((s) => s.updateGeminiSetting);

  const inputs = getNodeInputHandles(data);
  const outputs = getNodeOutputHandles(data);
  const promptH = inputs.find((h) => h.id === "prompt")!;
  const systemH = inputs.find((h) => h.id === "system_prompt")!;
  const mediaHandles = inputs.filter((h) => !["prompt", "system_prompt"].includes(h.id));

  return (
    <>
      <InputRow h={promptH} connected={!!data.connectedInputs.prompt}>
        <Textarea
          value={data.inputs.prompt ?? ""}
          onChange={(v) => updateNodeInput(id, "prompt", v)}
          disabled={!!data.connectedInputs.prompt}
          placeholder="Enter your prompt..."
        />
      </InputRow>

      <InputRow h={systemH} connected={!!data.connectedInputs.system_prompt}>
        <Textarea
          value={data.inputs.system_prompt ?? ""}
          onChange={(v) => updateNodeInput(id, "system_prompt", v)}
          disabled={!!data.connectedInputs.system_prompt}
          placeholder="Write a system prompt..."
          rows={2}
        />
      </InputRow>

      {mediaHandles.map((h) => (
        <InputRow key={h.id} h={h} connected={!!data.connectedInputs[h.id]}>
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-2 text-[10px] text-gray-400">
            {data.connectedInputs[h.id] ? "Connected — sent to Gemini automatically." : "Connect an output to attach."}
          </div>
        </InputRow>
      ))}

      <div className="rounded-lg border border-gray-200 bg-gray-50">
        <button
          type="button"
          onClick={() => toggleGeminiSettings(id)}
          className="nodrag flex w-full items-center gap-1 px-2.5 py-2 text-[11px] font-medium text-gray-500"
        >
          {data.settingsOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
          Settings
        </button>
        {data.settingsOpen ? (
          <div className="grid gap-2 px-2.5 pb-2.5">
            <label className="text-[10px] text-gray-500">Temperature: {data.settings?.temperature ?? 1}</label>
            <input
              type="range"
              min={0}
              max={2}
              step={0.1}
              value={data.settings?.temperature ?? 1}
              onChange={(e) => updateGeminiSetting(id, "temperature", Number(e.target.value))}
              className="nodrag w-full accent-violet-500"
            />
            <label className="text-[10px] text-gray-500">Max output tokens</label>
            <NumberInput
              value={String(data.settings?.maxOutputTokens ?? 2048)}
              onChange={(v) => updateGeminiSetting(id, "maxOutputTokens", Number(v) || 0)}
            />
          </div>
        ) : null}
      </div>

      <OutputSection label={outputs[0].label} handle={outputs[0]}>
        {data.outputs.response ? (
          <div className="max-h-52 overflow-y-auto whitespace-pre-wrap text-xs leading-5 text-gray-700">
            {data.outputs.response}
          </div>
        ) : (
          <NoOutput running={data.status === "running"} label="No response yet" />
        )}
      </OutputSection>
    </>
  );
}

/* ---------- Response ---------- */

function ResponseBody({ data }: { data: NextflowNode["data"] }) {
  const inputs = getNodeInputHandles(data);
  const resultH = inputs[0];
  const collected = data.collected ?? [];

  return (
    <>
      <InputRow h={resultH} connected={!!data.connectedInputs.result}>
        <div className="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-2 text-[10px] text-gray-400">
          Connect final outputs to collect them here.
        </div>
      </InputRow>

      <div className="text-[11px] font-medium text-gray-600">Final Output</div>
      {collected.length > 0 ? (
        <div className="grid gap-2">
          {collected.map((c, i) => (
            <div key={i} className="rounded-lg border border-gray-200 bg-gray-50 p-2">
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wide text-gray-400">{c.label}</div>
              {c.valueType === "image_url" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.value} alt={c.label} className="max-h-40 w-full rounded object-cover" />
              ) : (
                <div className="max-h-40 overflow-y-auto whitespace-pre-wrap text-xs leading-5 text-gray-700">{c.value}</div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <NoOutput running={data.status === "running"} label="No output yet" />
      )}
    </>
  );
}

/* ---------- shared output box ---------- */

function OutputSection(props: { label: string; handle: HandleSpec; children: React.ReactNode }) {
  return (
    <div className="relative pt-1">
      <OutHandle h={props.handle} />
      <div className="mb-1 text-right text-[11px] font-medium text-gray-600">{props.label}</div>
      <div className="rounded-lg border border-gray-200 bg-gray-50 p-2.5">{props.children}</div>
    </div>
  );
}

function NoOutput({ running, label }: { running?: boolean; label?: string }) {
  return (
    <div className="py-6 text-center text-[11px] text-gray-400">
      {running ? "Running…" : label ?? "No output yet"}
    </div>
  );
}

/* ---------- root ---------- */

const HEADERS: Record<string, { title: string; icon: React.ReactNode; barColor: string }> = {
  request_inputs: { title: "Request Inputs", icon: <Braces className="size-4 text-sky-500" />, barColor: "#0ea5e9" },
  crop_image: { title: "Crop Image", icon: <Crop className="size-4 text-violet-500" />, barColor: "#8b5cf6" },
  gemini: { title: "Gemini 3.1 Pro", icon: <Sparkles className="size-4 text-fuchsia-500" />, barColor: "#d946ef" },
  response: { title: "Response", icon: <Target className="size-4 text-emerald-500" />, barColor: "#10b981" },
};

export default function PyNode(props: NodeProps<NextflowNode>) {
  const { id, data, selected } = props;
  const setGeminiModel = useWorkflowStore((s) => s.setGeminiModel);
  const createRunOnServer = useWorkflowStore((s) => s.createRunOnServer);
  const deleteSelection = useWorkflowStore((s) => s.deleteSelection);
  const [menuOpen, setMenuOpen] = useState(false);

  const status = data.status ?? "idle";
  const running = status === "running";
  const spec = NODE_SPECS[data.kind];
  const header = HEADERS[data.kind] ?? HEADERS.gemini;
  const executable = data.kind === "crop_image" || data.kind === "gemini";
  const canRunGemini =
    data.kind !== "gemini" || data.connectedInputs.prompt || (data.inputs.prompt ?? "").trim().length > 0;

  const statusRing =
    status === "success"
      ? "ring-1 ring-emerald-300"
      : status === "error"
        ? "ring-1 ring-red-300"
        : selected
          ? "ring-2 ring-violet-400"
          : "ring-1 ring-gray-200";

  return (
    <div
      className={[
        "w-[22rem] overflow-visible rounded-2xl bg-white text-gray-900 shadow-[0_8px_30px_rgba(0,0,0,0.10)]",
        statusRing,
        running ? "py-node-running" : "",
      ].join(" ")}
    >
      {/* header */}
      <div className="flex items-center gap-2 border-b border-gray-100 px-3 py-2.5">
        <span className="flex size-6 items-center justify-center">{header.icon}</span>
        <div className="min-w-0 flex-1">
          {data.kind === "gemini" ? (
            <select
              value={data.model ?? GEMINI_MODELS[0].value}
              onChange={(e) => setGeminiModel(id, e.target.value)}
              className="nodrag -ml-1 max-w-[10rem] truncate rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm font-semibold text-gray-800 outline-none hover:border-gray-200 focus:border-violet-400"
            >
              {GEMINI_MODELS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          ) : (
            <div className="truncate text-sm font-semibold text-gray-800">{header.title}</div>
          )}
        </div>

        {executable ? (
          <>
            <HeaderIconBtn title="Info">
              <Info className="size-3.5" />
            </HeaderIconBtn>
            <HeaderIconBtn
              title="Run this node"
              onClick={() =>
                canRunGemini && !running ? void createRunOnServer({ scope: "SINGLE", nodeIds: [id] }) : undefined
              }
            >
              <RotateCw className={running ? "size-3.5 animate-spin" : "size-3.5"} />
            </HeaderIconBtn>
            <button
              type="button"
              onClick={() => (canRunGemini && !running ? void createRunOnServer({ scope: "SINGLE", nodeIds: [id] }) : undefined)}
              disabled={!canRunGemini || running}
              className="nodrag flex h-6 items-center gap-1 rounded-md bg-emerald-50 px-2 text-[11px] font-semibold text-emerald-600 hover:bg-emerald-100 disabled:opacity-40"
            >
              <Play className="size-3" /> Run
            </button>
          </>
        ) : null}

        {spec.deletable ? (
          <div className="relative">
            <HeaderIconBtn title="More" onClick={() => setMenuOpen((v) => !v)}>
              <MoreHorizontal className="size-4" />
            </HeaderIconBtn>
            {menuOpen ? (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 top-7 z-20 w-32 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      deleteSelection([id], []);
                    }}
                    className="nodrag flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-red-500 hover:bg-red-50"
                  >
                    <Trash2 className="size-3.5" /> Delete
                  </button>
                </div>
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* body */}
      <div className="grid gap-3 p-3">
        {data.kind === "request_inputs" ? <RequestInputsBody id={id} data={data} /> : null}
        {data.kind === "crop_image" ? <CropBody id={id} data={data} /> : null}
        {data.kind === "gemini" ? <GeminiBody id={id} data={data} /> : null}
        {data.kind === "response" ? <ResponseBody data={data} /> : null}

        {data.errorMessage ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-2 text-[11px] text-red-600">
            {data.errorMessage}
          </div>
        ) : null}
      </div>
    </div>
  );
}
