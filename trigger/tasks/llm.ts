import { task } from "@trigger.dev/sdk";
import { z } from "zod";
import { GoogleGenerativeAI, type Part } from "@google/generative-ai";

/**
 * Gemini LLM node execution. Supports multimodal vision (multiple images).
 * Defaults to Gemini 3.1 Pro to match the Galaxy.ai reference.
 */
export const runGemini = task({
  id: "node.gemini.run",
  run: async (payload: unknown) => {
    const schema = z.object({
      model: z.string().min(1).default("gemini-2.5-flash"),
      systemPrompt: z.string().optional(),
      prompt: z.string().min(1),
      imageUrls: z.array(z.string().url()).default([]),
      temperature: z.number().min(0).max(2).optional(),
      maxOutputTokens: z.number().int().positive().optional(),
    });

    const input = schema.parse(payload);
    const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    if (!apiKey) throw new Error("Missing env: GOOGLE_GENERATIVE_AI_API_KEY");

    // Map legacy/placeholder model ids to a real, available model. The old default
    // "gemini-3.1-pro" isn't a callable id and 3.1-pro-preview needs paid quota, so
    // legacy nodes fall back to the cheap, widely-available 2.5 Flash.
    const MODEL_ALIASES: Record<string, string> = {
      "gemini-3.1-pro": "gemini-2.5-flash",
    };
    const modelId = MODEL_ALIASES[input.model] ?? input.model;

    const client = new GoogleGenerativeAI(apiKey);
    const model = client.getGenerativeModel({
      model: modelId,
      systemInstruction: input.systemPrompt || undefined,
      generationConfig: {
        temperature: input.temperature,
        maxOutputTokens: input.maxOutputTokens,
      },
    });

    const parts: Part[] = [{ text: input.prompt }];

    // Gemini expects inlineData for images; fetch each URL and base64-encode it.
    for (const url of input.imageUrls) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Failed to fetch image: ${url}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const contentType = res.headers.get("content-type") ?? "image/jpeg";
      parts.push({ inlineData: { data: buf.toString("base64"), mimeType: contentType } });
    }

    const result = await model.generateContent({ contents: [{ role: "user", parts }] });
    const text = result.response.text();
    return { ok: true as const, text };
  },
});
