import nextEnv from "@next/env";
import { connectDatabase } from "../src/db/client";
import { importMenus, replaceAccess } from "../src/db/import-access";

async function main() {
  const mode = process.argv[2];
  if (process.argv.length !== 3 || (mode !== "replace" && mode !== "menus") || process.stdin.isTTY) {
    throw new Error("Pipe an access snapshot to npm run db:import-access -- replace or -- menus.");
  }
  nextEnv.loadEnvConfig(process.cwd());
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");

  process.stdin.setEncoding("utf8");
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  const snapshot: unknown = JSON.parse(raw);
  const { db, pool } = connectDatabase(url);
  try {
    if (mode === "menus") {
      console.log(`Imported ${await importMenus(db, snapshot)} menus into the existing access database.`);
    } else {
      const result = await replaceAccess(db, snapshot);
      console.log(`Imported ${result.users} users, ${result.roles} roles, ${result.permissions} permissions, and ${result.menus} menus.`);
    }
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  // Database errors can include the statement parameters and password hashes.
  console.error("Access import failed. Check DATABASE_URL, migrations, and the Laravel snapshot format.");
  process.exitCode = 1;
});
