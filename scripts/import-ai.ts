import nextEnv from "@next/env";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { encryptAiKey, providerUrl } from "../src/ai/config";
import { connectDatabase } from "../src/db/client";
import { aiConfigs } from "../src/db/media-ai-schema";

async function main() {
  if (process.stdin.isTTY) throw new Error("Pipe the Laravel AI settings export into this command.");
  nextEnv.loadEnvConfig(process.cwd());
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required.");
  const shape = z.array(z.object({
    id: z.number().int().positive(), model_name: z.string().trim().min(1).max(255),
    base_url: z.string().trim().min(1).max(255), api_key: z.string().trim().min(1).max(4096),
  }));
  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) input += chunk;
  const configs = shape.parse(JSON.parse(input)).map((item) => {
    const baseUrl = providerUrl(item.base_url);
    if (!baseUrl) throw new Error("AI provider must be allowlisted.");
    return { id: item.id, name: item.model_name, baseUrl, encryptedKey: encryptAiKey(item.api_key), updatedAt: new Date() };
  });
  const { db, pool } = connectDatabase(url);
  try {
    await db.transaction(async (tx) => {
      for (const { id, ...entry } of configs) {
        await tx.insert(aiConfigs).values({ id, ...entry }).onConflictDoUpdate({ target: aiConfigs.id, set: entry });
      }
      await tx.execute(sql`
        select setval(pg_get_serial_sequence('ai_configs', 'id'), coalesce(max(id), 1), max(id) is not null) from ${aiConfigs}
      `);
    });
    console.log(`Imported ${configs.length} AI configurations.`);
  } finally {
    await pool.end();
  }
}
main().catch(() => {
  console.error("AI import failed. Check DATABASE_URL, CMS_AI_KEY, allowed provider origins, and the Laravel export.");
  process.exitCode = 1;
});
