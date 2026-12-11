import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { decryptAiKey, encryptAiKey, listAiConfigs, providerUrl, publicAiConfig } from "../../../../ai/config";
import { adminJson, adminRequest } from "../../../../auth/admin";
import { database } from "../../../../db/client";
import { aiConfigs } from "../../../../db/media-ai-schema";

const changes = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(255),
  baseUrl: z.string().trim().min(1).max(255),
  apiKey: z.string().trim().max(4096).optional(),
  createOnly: z.boolean().optional(),
});

export async function GET(request: Request) {
  const actor = await adminRequest(request, "user.manage");
  if (actor instanceof Response) return actor;
  return adminJson({ data: await listAiConfigs() });
}

export async function POST(request: Request) {
  const actor = await adminRequest(request, "user.manage");
  if (actor instanceof Response) return actor;
  const parsed = changes.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return adminJson({ message: "Isi nama model dan URL provider sebelum menguji koneksi." }, 422);
  const { id, name, apiKey } = parsed.data;
  const baseUrl = providerUrl(parsed.data.baseUrl);
  if (!baseUrl) return adminJson({ message: "Gunakan URL HTTPS dari provider yang diizinkan." }, 422);

  try {
    const origin = new URL(baseUrl).origin;
    let key = apiKey;
    if (!key && id) {
      const [stored] = await database().select({ baseUrl: aiConfigs.baseUrl, key: aiConfigs.encryptedKey })
        .from(aiConfigs).where(eq(aiConfigs.id, id));
      if (!stored) return adminJson({ message: "Konfigurasi AI tidak ditemukan." }, 404);
      if (new URL(stored.baseUrl).origin !== origin) {
        return adminJson({ message: "Masukkan API key baru jika mengganti provider." }, 422);
      }
      key = decryptAiKey(stored.key);
    }
    if (!key) return adminJson({ message: "Isi API key sebelum menguji koneksi." }, 422);

    const limit = origin === "https://api.openai.com" ? { max_completion_tokens: 1 } : { max_tokens: 1 };
    const response = await fetch(baseUrl + "/chat/completions", {
      method: "POST", redirect: "error", cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(12_000)]),
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ model: name, messages: [{ role: "user", content: "Reply OK." }], stream: false, ...limit }),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      if (response.status === 401 || response.status === 403) {
        return adminJson({ message: "Provider menolak API key atau akses ke model ini." }, 422);
      }
      if (response.status === 429) return adminJson({ message: "Provider membatasi permintaan. Coba lagi nanti." }, 429);
      if (response.status < 500) return adminJson({ message: "Provider menolak pengujian. Periksa nama model dan Base URL." }, 422);
      return adminJson({ message: "Provider sedang bermasalah. Coba lagi nanti." }, 502);
    }
    const result = await response.json();
    if (!Array.isArray(result?.choices) || result.choices.length === 0) {
      return adminJson({ message: "Respons provider tidak sesuai format Chat Completions." }, 502);
    }
    return adminJson({ message: "Model merespons. Koneksi berhasil." });
  } catch {
    return adminJson({ message: "Koneksi gagal. Periksa Base URL atau coba lagi." }, 502);
  }
}

export async function PUT(request: Request) {
  const actor = await adminRequest(request, "user.manage");
  if (actor instanceof Response) return actor;
  const parsed = changes.safeParse(await request.json().catch(() => null));
  const baseUrl = parsed.success && providerUrl(parsed.data.baseUrl);
  if (!parsed.success || !baseUrl || (!parsed.data.id && !parsed.data.apiKey)) {
    return adminJson({ message: "Isi nama model, URL provider yang diizinkan, dan API key untuk konfigurasi baru." }, 422);
  }
  const { id, name, apiKey, createOnly } = parsed.data;
  const db = database();
  try {
    const values = { name, baseUrl, updatedAt: new Date() };
    let previousBase: string | undefined;
    if (id && !apiKey) {
      const [previous] = await db.select({ baseUrl: aiConfigs.baseUrl }).from(aiConfigs).where(eq(aiConfigs.id, id));
      if (!previous) return adminJson({ message: "Konfigurasi AI tidak ditemukan." }, 404);
      if (new URL(previous.baseUrl).origin !== new URL(baseUrl).origin) {
        return adminJson({ message: "Masukkan API key baru jika mengganti provider." }, 422);
      }
      previousBase = previous.baseUrl;
    }
    if (id) {
      const [config] = await db.update(aiConfigs).set({ ...values, ...(apiKey ? { encryptedKey: encryptAiKey(apiKey) } : {}) })
        .where(and(eq(aiConfigs.id, id), previousBase ? eq(aiConfigs.baseUrl, previousBase) : undefined)).returning(publicAiConfig);
      return config ? adminJson({ data: config }) : adminJson({ message: "Konfigurasi AI tidak ditemukan." }, 404);
    }
    const encryptedKey = encryptAiKey(apiKey!);
    const insert = db.insert(aiConfigs).values({ ...values, encryptedKey });
    const [config] = await (createOnly ? insert
      : insert.onConflictDoUpdate({ target: aiConfigs.name, set: { ...values, encryptedKey } })).returning(publicAiConfig);
    return config ? adminJson({ data: config }) : adminJson({ message: "Konfigurasi AI tidak ditemukan." }, 404);
  } catch (error) {
    if ((error as { cause?: { code?: string } }).cause?.code === "23505") {
      return adminJson({ message: "Nama model sudah digunakan." }, 409);
    }
    return adminJson({ message: "Konfigurasi AI gagal disimpan." }, 503);
  }
}

export async function DELETE(request: Request) {
  const actor = await adminRequest(request, "user.manage");
  if (actor instanceof Response) return actor;
  const body = z.object({ id: z.number().int().positive() }).safeParse(await request.json().catch(() => null));
  if (!body.success) return adminJson({ message: "ID konfigurasi tidak valid." }, 422);
  const rows = await database().delete(aiConfigs).where(eq(aiConfigs.id, body.data.id)).returning({ id: aiConfigs.id });
  return rows.length ? adminJson({ success: true }) : adminJson({ message: "Konfigurasi AI tidak ditemukan." }, 404);
}
