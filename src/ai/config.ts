import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { asc } from "drizzle-orm";
import { database } from "../db/client";
import { aiConfigs } from "../db/media-ai-schema";

export const publicAiConfig = { id: aiConfigs.id, name: aiConfigs.name, baseUrl: aiConfigs.baseUrl };

export function listAiConfigs() {
  return database().select(publicAiConfig).from(aiConfigs).orderBy(asc(aiConfigs.name));
}

export function providerUrl(input: string) {
  try {
    const url = new URL(input);
    const origins = (process.env.AI_PROVIDER_ORIGINS || "https://api.openai.com").split(",").map((entry) => entry.trim());
    return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash &&
      origins.includes(url.origin) ? url.href.replace(/\/+$/, "") : null;
  } catch {
    return null;
  }
}

function encryptionKey() {
  const key = Buffer.from(process.env.CMS_AI_KEY ?? "", "base64");
  if (key.length !== 32) throw new Error("CMS_AI_KEY must contain 32 base64-encoded bytes.");
  return key;
}

export function encryptAiKey(secret: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), nonce);
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString("base64");
}

export function decryptAiKey(secret: string) {
  const data = Buffer.from(secret, "base64");
  const cipher = createDecipheriv("aes-256-gcm", encryptionKey(), data.subarray(0, 12));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString("utf8");
}
