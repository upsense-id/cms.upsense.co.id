import { z } from "zod";
import { blogPrompt } from "./blog-prompt";
import { blogSlug, draftSchema, type Draft } from "./draft";
import { consumeEvents } from "./events";
import { sanitizeDraftHtml } from "./html";

const strings = ["title", "slug", "excerpt", "content", "meta_title", "meta_description"] as const;
const arrays = ["keywords", "tags"] as const;
const asString = (value: unknown) => typeof value === "string" ? value.trim() : "";
const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value)
  ? value as Record<string, unknown> : {};

function inputFrom(workspace: string) {
  let parsed: unknown;
  try { parsed = JSON.parse(workspace); } catch { /* A short keyword is a valid brief. */ }
  const input = parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? record(parsed) : { primary_keyword: workspace, topic: workspace };
  const research = input.research_required ?? true;
  const sources = z.array(z.object({ url: z.string().trim().min(1), title: z.string().optional(),
    summary: z.string().optional() })).catch([]).parse(input.research_sources);
  return {
    primary_keyword: "", topic: "", market: "Indonesia", language: "Bahasa Indonesia",
    article_type: "article", target_audience: "calon pelanggan yang mencari informasi relevan",
    brand_name: "", brand_context: "", cta: "", must_include: [], must_avoid: [],
    ...input,
    research_required: research === true || /^(1|true|on|yes)$/i.test(asString(String(research))),
    research_sources: sources.map(({ url, title, summary }) => ({
      url, title: title?.trim() ?? "Sumber referensi", summary: summary?.trim() ?? "",
    })),
  };
}

function parse(text: string): unknown {
  for (const candidate of [text, text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/gi, ""),
    text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)]) {
    try { return JSON.parse(candidate); } catch { /* Try the undecorated JSON. */ }
  }
  return null;
}

function* candidates(value: unknown): Generator<string> {
  if (typeof value === "string") yield value;
  else if (Array.isArray(value)) {
    for (const item of value) yield* candidates(item);
  } else {
    const values = record(value);
    for (const key of ["output_text", "text", "value", "content", "output", "choices", "message", "delta"]) {
      if (key in values) yield* candidates(values[key]);
    }
  }
}

function normalize(value: unknown) {
  const payload = record(value);
  const result = {
    ...Object.fromEntries(strings.map((key) => [key, asString(payload[key])])),
    slug: blogSlug(asString(payload.slug) || asString(payload.title)),
    content: sanitizeDraftHtml(asString(payload.content)),
    ...Object.fromEntries(arrays.map((key) => [key,
      [...new Set(Array.isArray(payload[key]) ? payload[key].map(asString).filter(Boolean) : [])]])),
  };
  const parsed = draftSchema.safeParse(result);
  return parsed.success ? parsed.data : null;
}

const schema = {
  type: "object",
  properties: {
    ...Object.fromEntries(strings.map((key) => [key, { type: "string" }])),
    ...Object.fromEntries(arrays.map((key) => [key, { type: "array", items: { type: "string" } }])),
  },
  required: [...strings, ...arrays],
  additionalProperties: false,
};

export async function generateDraft(
  workspace: string,
  config: { name: string; baseUrl: string; apiKey: string },
  onChunk: (text: string) => void,
  signal: AbortSignal,
): Promise<Draft> {
  const response = await fetch(config.baseUrl + "/chat/completions", {
    method: "POST", redirect: "error", cache: "no-store", signal,
    headers: { Authorization: "Bearer " + config.apiKey, "Content-Type": "application/json",
      Accept: "text/event-stream, application/json" },
    body: JSON.stringify({
      model: config.name,
      messages: [
        { role: "system", content: blogPrompt + "\n\nOUTPUT_JSON_SCHEMA:\n" + JSON.stringify(schema, null, 2) },
        { role: "user", content: "INPUT_JSON:\n" + JSON.stringify(inputFrom(workspace.trim())) },
      ],
      response_format: { type: "json_object" }, temperature: 0.5, stream: true,
    }),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("Provider AI gagal merespons.");
  }

  let draft = "";
  const raw = await consumeEvents(response.body, (data) => {
    if (data === "[DONE]") return;
    const event = record(parse(data));
    const choice = Array.isArray(event.choices) ? record(event.choices[0]) : {};
    const piece = record(choice.delta).content;
    if (typeof piece === "string" && piece) {
      draft += piece;
      onChunk(piece);
    }
  });
  const body = parse(draft || raw);
  const direct = normalize(body);
  if (direct) return direct;
  for (const candidate of candidates(body)) {
    const fallback = normalize(parse(candidate));
    if (fallback) return fallback;
  }
  throw new Error("Respons AI tidak dapat diparse.");
}
