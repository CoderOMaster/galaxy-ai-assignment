"use client";

import React, { useMemo, useState } from "react";
import {
  Crop,
  Search,
  Sparkles,
  Music,
  Image as ImageIcon,
  Video,
  Layers,
  Clock,
  type LucideIcon,
} from "lucide-react";
import type { NodeCategory, NodeKind } from "@/src/workflow/types";

type PickerItem = {
  kind: NodeKind | "coming_soon";
  label: string;
  description: string;
  category: Exclude<NodeCategory, "Recent">;
  icon: LucideIcon;
  iconClass: string;
  enabled: boolean;
};

const ITEMS: PickerItem[] = [
  {
    kind: "crop_image",
    label: "Crop Image",
    description: "Crop an image by percentage (FFmpeg)",
    category: "Image",
    icon: Crop,
    iconClass: "bg-violet-100 text-violet-600",
    enabled: true,
  },
  {
    kind: "gemini",
    label: "Gemini 3.1 Pro",
    description: "Run Google Gemini with vision",
    category: "Others",
    icon: Sparkles,
    iconClass: "bg-fuchsia-100 text-fuchsia-600",
    enabled: true,
  },
  {
    kind: "coming_soon",
    label: "Upscale Image",
    description: "Coming soon",
    category: "Image",
    icon: ImageIcon,
    iconClass: "bg-gray-100 text-gray-400",
    enabled: false,
  },
  {
    kind: "coming_soon",
    label: "Generate Video",
    description: "Coming soon",
    category: "Video",
    icon: Video,
    iconClass: "bg-gray-100 text-gray-400",
    enabled: false,
  },
  {
    kind: "coming_soon",
    label: "Text to Speech",
    description: "Coming soon",
    category: "Audio",
    icon: Music,
    iconClass: "bg-gray-100 text-gray-400",
    enabled: false,
  },
];

const CATEGORIES: Array<{ key: NodeCategory; icon: LucideIcon }> = [
  { key: "Recent", icon: Clock },
  { key: "Image", icon: ImageIcon },
  { key: "Video", icon: Video },
  { key: "Audio", icon: Music },
  { key: "Others", icon: Layers },
];

export function NodePicker(props: {
  open: boolean;
  onClose: () => void;
  onPick: (kind: NodeKind) => void;
  recentKinds: NodeKind[];
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<NodeCategory>("Recent");

  const recentItems = useMemo(() => {
    const seen = new Set<string>();
    const list: PickerItem[] = [];
    for (const k of props.recentKinds) {
      if (seen.has(k)) continue;
      seen.add(k);
      const item = ITEMS.find((i) => i.kind === k);
      if (item) list.push(item);
    }
    return list;
  }, [props.recentKinds]);

  if (!props.open) return null;

  const q = query.trim().toLowerCase();
  const source = category === "Recent" ? (q ? ITEMS : recentItems) : ITEMS.filter((i) => i.category === category);
  const filtered = q
    ? ITEMS.filter((i) => i.label.toLowerCase().includes(q) || i.description.toLowerCase().includes(q))
    : source;

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={props.onClose} />
      <div className="absolute bottom-20 left-1/2 z-50 w-[30rem] -translate-x-1/2 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl">
        <div className="flex items-center gap-2 border-b border-gray-100 px-3 py-2.5">
          <Search className="size-4 text-gray-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search nodes..."
            className="h-7 flex-1 bg-transparent text-sm text-gray-800 outline-none placeholder:text-gray-400"
          />
        </div>

        {!q ? (
          <div className="flex gap-1 border-b border-gray-100 px-2 py-2">
            {CATEGORIES.map((c) => {
              const Icon = c.icon;
              const active = category === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setCategory(c.key)}
                  className={[
                    "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition",
                    active ? "bg-violet-100 text-violet-700" : "text-gray-500 hover:bg-gray-100 hover:text-gray-700",
                  ].join(" ")}
                >
                  <Icon className="size-3.5" />
                  {c.key}
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-gray-400">
              {category === "Recent" ? "No recent nodes yet." : "Nothing here."}
            </div>
          ) : (
            <div className="grid gap-1.5">
              {filtered.map((item, i) => {
                const Icon = item.icon;
                return (
                  <button
                    key={`${item.kind}-${i}`}
                    type="button"
                    disabled={!item.enabled}
                    onClick={() => {
                      if (!item.enabled || item.kind === "coming_soon") return;
                      props.onPick(item.kind as NodeKind);
                      props.onClose();
                    }}
                    className={[
                      "flex items-center gap-3 rounded-xl border border-transparent px-2.5 py-2 text-left transition",
                      item.enabled ? "hover:border-gray-200 hover:bg-gray-50" : "cursor-not-allowed opacity-50",
                    ].join(" ")}
                  >
                    <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${item.iconClass}`}>
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-gray-800">{item.label}</span>
                      <span className="block truncate text-xs text-gray-400">{item.description}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
