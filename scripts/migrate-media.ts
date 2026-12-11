import { realpath } from "node:fs/promises";
import nextEnv from "@next/env";
import { connectDatabase, databaseUrl } from "../src/db/client";
import { migrateMedia, missingMedia } from "../src/media/migrate";

async function main() {
  nextEnv.loadEnvConfig(process.cwd());
  const url = databaseUrl();
  const [mode, folder] = process.argv.slice(2);
  if (!url || (mode !== "check" && !process.env.BLOB_READ_WRITE_TOKEN)) {
    throw new Error("Set DATABASE_URL and BLOB_READ_WRITE_TOKEN.");
  }
  const origin = process.env.LEGACY_MEDIA_ORIGIN ? new URL(process.env.LEGACY_MEDIA_ORIGIN).origin : undefined;
  const { db, pool } = connectDatabase(url);
  try {
    if (mode !== "check") {
      const source = await realpath(folder ?? "../storage/app/public");
      const result = await migrateMedia(db, source);
      console.log(`Uploaded ${result.uploaded} legacy images. Already migrated: ${result.skipped}.`);
    }
    const missing = await missingMedia(db, origin);
    if (missing.length) {
      console.error(`${missing.length} legacy image paths have no Blob mapping:`);
      for (const path of missing) console.error("/storage/" + path);
      process.exitCode = 1;
    } else {
      console.log("All legacy image paths in the imported content have Blob mappings.");
    }
  } finally {
    await pool.end();
  }
}
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Media migration failed.");
  process.exitCode = 1;
});
