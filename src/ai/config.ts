import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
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
  const value = process.env.LARAVEL_APP_KEY ?? "";
  const key = value.startsWith("base64:") ? Buffer.from(value.slice(7), "base64") : Buffer.from(value);
  if (key.length !== 32) throw new Error("Set LARAVEL_APP_KEY to the Laravel AES-256 application key.");
  return key;
}

function signature(key: Buffer, iv: string, value: string) {
  return createHmac("sha256", key).update(iv + value).digest();
}

export function encryptAiKey(secret: string) {
  const key = encryptionKey();
  const nonce = randomBytes(16);
  const cipher = createCipheriv("aes-256-cbc", key, nonce);
  const value = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]).toString("base64");
  const iv = nonce.toString("base64");
  const mac = signature(key, iv, value).toString("hex");
  return Buffer.from(JSON.stringify({ iv, value, mac, tag: "" })).toString("base64");
}

export function decryptAiKey(secret: string) {
  const key = encryptionKey();
  const { iv, value, mac, tag } = JSON.parse(Buffer.from(secret, "base64").toString("utf8"));
  if (typeof iv !== "string" || typeof value !== "string" || typeof mac !== "string" ||
    !/^[0-9a-f]{64}$/.test(mac) || (tag !== undefined && tag !== "")) {
    throw new Error("Invalid Laravel AI credential.");
  }
  if (!timingSafeEqual(signature(key, iv, value), Buffer.from(mac, "hex"))) {
    throw new Error("Invalid Laravel AI credential signature.");
  }
  const cipher = createDecipheriv("aes-256-cbc", key, Buffer.from(iv, "base64"));
  const plain = Buffer.concat([cipher.update(Buffer.from(value, "base64")), cipher.final()]).toString("utf8");
  const serialized = /^s:(\d+):"([\s\S]*)";$/.exec(plain);
  return serialized && Buffer.byteLength(serialized[2]) === Number(serialized[1]) ? serialized[2] : plain;
}
