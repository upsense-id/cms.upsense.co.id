import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

export function connectDatabase(url: string) {
  const pool = new Pool({ connectionString: url, allowExitOnIdle: true });
  pool.on("error", (error) => console.error("Idle PostgreSQL connection failed", error.message));
  return { pool, db: drizzle(pool) };
}

let connection: ReturnType<typeof connectDatabase> | undefined;

export function database() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is required");
  }
  connection ??= connectDatabase(url);
  return connection.db;
}
