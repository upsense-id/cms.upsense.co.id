import nextEnv from "@next/env";
import { connectDatabase } from "../src/db/client";
import { exportAccess, exportAi, exportContent } from "../src/db/export";

const exporters = { content: exportContent, access: exportAccess, ai: exportAi } as const;

async function main() {
  const [kind, extra] = process.argv.slice(2);
  if (!kind || extra || !Object.hasOwn(exporters, kind)) {
    console.error("Usage: npm run --silent db:export -- content|access|ai");
    process.exitCode = 1;
    return;
  }
  nextEnv.loadEnvConfig(process.cwd());
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const { db, pool } = connectDatabase(url);
  try {
    const snapshot = await exporters[kind as keyof typeof exporters](db);
    process.stdout.write(JSON.stringify(snapshot) + "\n");
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  // Access and AI exports contain credentials. Do not log database parameters or data.
  console.error("Export failed. Check DATABASE_URL, migrations and the key used to encrypt AI credentials.");
  process.exitCode = 1;
});
