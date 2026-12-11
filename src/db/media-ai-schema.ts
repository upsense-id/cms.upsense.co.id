import { bigint, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

export const mediaRedirects = mysqlTable("next_cms_media_redirects", {
  path: varchar({ length: 1024 }).notNull(),
  blobUrl: text("blob_url").notNull(),
  checksum: varchar({ length: 64 }),
});

export const aiConfigs = mysqlTable("ai_configs", {
  id: bigint({ mode: "number", unsigned: true }).autoincrement().primaryKey(),
  name: varchar("model_name", { length: 255 }).notNull(),
  baseUrl: varchar("base_url", { length: 255 }).notNull(),
  encryptedKey: text("api_key").notNull(),
  createdAt: timestamp("created_at", { mode: "date" }),
  updatedAt: timestamp("updated_at", { mode: "date" }),
});
