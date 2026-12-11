import { bigint, bigserial, boolean, index, integer, pgTable, primaryKey, text, timestamp, type AnyPgColumn } from "drizzle-orm/pg-core";

const date = () => timestamp({ withTimezone: true, mode: "date" });
const dates = () => ({
  createdAt: date().notNull().defaultNow(),
  updatedAt: date().notNull().defaultNow(),
});

export const users = pgTable("auth_users", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  legacyEmail: text(),
  // Keep the SQL name explicit so a reused Drizzle client can read this column after hot reload.
  legacyEmailVerifiedAt: timestamp("legacyEmailVerifiedAt", { withTimezone: true, mode: "date" }),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  ...dates(),
});

export const sessions = pgTable("auth_sessions", {
  id: text().primaryKey(),
  userId: text().notNull().references(() => users.id, { onDelete: "cascade" }),
  token: text().notNull().unique(),
  expiresAt: date().notNull(),
  ipAddress: text(),
  userAgent: text(),
  ...dates(),
}, (table) => [index().on(table.userId)]);

export const accounts = pgTable("auth_accounts", {
  id: text().primaryKey(),
  userId: text().notNull().references(() => users.id, { onDelete: "cascade" }),
  accountId: text().notNull(),
  providerId: text().notNull(),
  accessToken: text(),
  refreshToken: text(),
  idToken: text(),
  accessTokenExpiresAt: date(),
  refreshTokenExpiresAt: date(),
  scope: text(),
  password: text(),
  ...dates(),
}, (table) => [index().on(table.userId)]);

export const verification = pgTable("auth_verification", {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: date().notNull(),
  ...dates(),
}, (table) => [index().on(table.identifier)]);

export const rateLimit = pgTable("auth_rate_limit", {
  id: text().primaryKey(),
  key: text().notNull().unique(),
  count: integer().notNull(),
  lastRequest: bigint({ mode: "number" }).notNull(),
});

export const roles = pgTable("roles", {
  id: bigserial({ mode: "number" }).primaryKey(),
  name: text().notNull().unique(),
  slug: text().notNull().unique(),
  description: text(),
  isActive: boolean().notNull().default(true),
});

export const permissions = pgTable("permissions", {
  id: bigserial({ mode: "number" }).primaryKey(),
  name: text().notNull().unique(),
  slug: text().notNull().unique(),
  group: text(),
  description: text(),
});

export const roleUsers = pgTable("role_user", {
  userId: text().notNull().references(() => users.id, { onDelete: "cascade" }),
  roleId: bigint({ mode: "number" }).notNull().references(() => roles.id, { onDelete: "cascade" }),
}, (table) => [primaryKey({ columns: [table.userId, table.roleId] })]);

export const permissionRoles = pgTable("permission_role", {
  roleId: bigint({ mode: "number" }).notNull().references(() => roles.id, { onDelete: "cascade" }),
  permissionId: bigint({ mode: "number" }).notNull().references(() => permissions.id, { onDelete: "cascade" }),
}, (table) => [primaryKey({ columns: [table.roleId, table.permissionId] })]);

export const menus = pgTable("menus", {
  id: bigserial({ mode: "number" }).primaryKey(),
  parentId: bigint({ mode: "number" }).references((): AnyPgColumn => menus.id, { onDelete: "set null" }),
  permissionId: bigint({ mode: "number" }).references(() => permissions.id, { onDelete: "set null" }),
  title: text().notNull(),
  slug: text().notNull().unique(),
  route: text(),
  url: text(),
  icon: text(),
  sortOrder: integer().notNull().default(0),
  isActive: boolean().notNull().default(true),
}, (table) => [index().on(table.parentId, table.sortOrder)]);

export const menuRoles = pgTable("menu_role", {
  menuId: bigint({ mode: "number" }).notNull().references(() => menus.id, { onDelete: "cascade" }),
  roleId: bigint({ mode: "number" }).notNull().references(() => roles.id, { onDelete: "cascade" }),
}, (table) => [primaryKey({ columns: [table.menuId, table.roleId] })]);
