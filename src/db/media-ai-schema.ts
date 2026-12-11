import { bigserial, pgTable, text, timestamp, varchar } from "drizzle-orm/pg-core";

export const mediaRedirects = pgTable("media_redirects", {
  path: text().primaryKey(),
  blobUrl: text().notNull(),
  checksum: varchar({ length: 64 }),
});

export const aiConfigs = pgTable("ai_configs", {
  id: bigserial({ mode: "number" }).primaryKey(),
  name: varchar({ length: 255 }).notNull().unique(),
  baseUrl: varchar({ length: 255 }).notNull(),
  encryptedKey: text().notNull(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
