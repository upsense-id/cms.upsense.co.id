import type { SQL } from "drizzle-orm";
import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import { createPool } from "mysql2";

export function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const { DB_HOST, DB_PORT = "3306", DB_DATABASE, DB_USERNAME, DB_PASSWORD } = process.env;
  if (!DB_HOST || !DB_DATABASE || !DB_USERNAME || DB_PASSWORD === undefined) {
    throw new Error("Set DATABASE_URL or the Laravel DB_HOST, DB_DATABASE, DB_USERNAME, and DB_PASSWORD variables.");
  }
  const url = new URL("mysql://" + DB_HOST);
  url.port = DB_PORT;
  url.pathname = "/" + encodeURIComponent(DB_DATABASE);
  url.username = encodeURIComponent(DB_USERNAME);
  url.password = encodeURIComponent(DB_PASSWORD);
  return url.href;
}

export function connectDatabase(url: string) {
  if (new URL(url).protocol !== "mysql:") throw new Error("DATABASE_URL must use mysql://.");
  const pool = createPool({
    uri: url, timezone: "Z", charset: "utf8mb4_unicode_ci",
    connectionLimit: 4, maxIdle: 2, idleTimeout: 30_000, queueLimit: 32, connectTimeout: 10_000,
    ...(process.env.DB_SSL === "true" && {
      ssl: { rejectUnauthorized: true, verifyIdentity: true, ...(process.env.DB_SSL_CA && { ca: process.env.DB_SSL_CA }) },
    }),
  });
  pool.on("connection", (connection) => {
    connection.query("set time_zone = '+00:00'", (error) => {
      if (error) connection.destroy();
    });
  });
  const client = pool.promise();
  return { pool: client, db: drizzle(client) };
}

export type CmsDatabase = MySql2Database;

export async function queryRows<T>(db: Pick<CmsDatabase, "execute">, query: SQL): Promise<T[]> {
  const [rows] = await db.execute(query);
  if (!Array.isArray(rows)) throw new Error("MySQL query did not return rows.");
  return rows as T[];
}

let connection: ReturnType<typeof connectDatabase> | undefined;

export function database() {
  connection ??= connectDatabase(databaseUrl());
  return connection.db;
}
