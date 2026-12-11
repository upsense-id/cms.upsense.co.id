import { eq } from "drizzle-orm";
import { z } from "zod";
import { decryptAiKey, providerUrl } from "../../../../../ai/config";
import { generateDraft } from "../../../../../ai/generate";
import { adminJson, adminRequest } from "../../../../../auth/admin";
import { database } from "../../../../../db/client";
import { aiConfigs } from "../../../../../db/media-ai-schema";

export const maxDuration = 120;
const options = z.object({
  ai_workspace: z.string().trim().min(1).max(50000),
  ai_config: z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)]).pipe(z.number().int().positive()),
});

export async function POST(request: Request) {
  const actor = await adminRequest(request, "blog.manage");
  if (actor instanceof Response) return actor;
  const payload = options.safeParse(await request.json().catch(() => null));
  if (!payload.success) return adminJson({ message: "Pilih model dan isi brief artikel." }, 422);

  const [config] = await database().select().from(aiConfigs).where(eq(aiConfigs.id, payload.data.ai_config));
  if (!config) return adminJson({ message: "Konfigurasi AI tidak ditemukan." }, 404);
  const baseUrl = providerUrl(config.baseUrl);
  if (!baseUrl) return adminJson({ message: "Provider AI belum diizinkan." }, 422);

  const abort = new AbortController();
  const signal = AbortSignal.any([request.signal, abort.signal, AbortSignal.timeout(90_000)]);
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: object) => {
        if (!abort.signal.aborted) controller.enqueue(encoder.encode("data: " + JSON.stringify(event) + "\n\n"));
      };
      try {
        const draft = await generateDraft(payload.data.ai_workspace, {
          name: config.name, baseUrl, apiKey: decryptAiKey(config.encryptedKey),
        }, (text) => send({ type: "chunk", text }), signal);
        send({ type: "done", data: draft });
      } catch {
        send({ type: "error", message: "Gagal membuat draft AI. Periksa konfigurasi provider atau coba lagi." });
      } finally {
        if (!abort.signal.aborted) controller.close();
      }
    },
    cancel() { abort.abort(); },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
  });
}
