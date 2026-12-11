import { readFile } from "node:fs/promises";
import nextEnv from "@next/env";
import { connectDatabase, databaseUrl } from "../src/db/client";

async function main() {
  nextEnv.loadEnvConfig(process.cwd());
  const { pool } = connectDatabase(databaseUrl());
  try {
    const migration = await readFile(new URL("../mysql/0001_cms.sql", import.meta.url), "utf8");
    for (const statement of migration.split(";").map((part) => part.trim()).filter(Boolean)) {
      await pool.query(statement);
    }
    console.log("CMS MySQL tables are ready.");
  } finally {
    await pool.end();
  }
}

main().catch((error: { code?: string; cause?: { code?: string } }) => {
  console.error("MySQL setup failed. Check the connection, Laravel schema, and CREATE permissions.", error.code ?? error.cause?.code ?? "");
  process.exitCode = 1;
});
