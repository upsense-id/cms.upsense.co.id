import { readFile } from "node:fs/promises";
import nextEnv from "@next/env";
import { connectDatabase } from "../src/db/client";
import { replaceContent } from "../src/db/import-content";

async function main() {
  const [flag, path, extra] = process.argv.slice(2);
  if (flag !== "replace" || !path || extra) {
    throw new Error("Usage: npm run db:import -- replace <snapshot.json>");
  }

  nextEnv.loadEnvConfig(process.cwd());
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const snapshot = JSON.parse(await readFile(path, "utf8"));
  const { db, pool } = connectDatabase(url);
  try {
    await replaceContent(db, snapshot);
    console.log("CMS content snapshot imported.");
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Import failed");
  process.exitCode = 1;
});
