import { bigint, boolean, int, mysqlTable, text, timestamp, varchar, type AnyMySqlColumn } from "drizzle-orm/mysql-core";

const id = (name?: string) => bigint(name ?? "", { mode: "number", unsigned: true });
const autoId = () => id().autoincrement().primaryKey();
const date = (name: string) => timestamp(name, { mode: "string" });
const line = (name?: string) => varchar(name ?? "", { length: 255 });

export const users = mysqlTable("users", {
  id: autoId(),
  name: line().notNull(),
  email: line().notNull(),
  password: line().notNull(),
  emailVerifiedAt: date("email_verified_at"),
});

export const sessions = mysqlTable("next_cms_sessions", {
  tokenHash: varchar("token_hash", { length: 64 }).primaryKey(),
  userId: id("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
});

export const rateLimits = mysqlTable("next_cms_rate_limits", {
  key: varchar({ length: 64 }).primaryKey(),
  attempts: int().notNull(),
  expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
});

export const roles = mysqlTable("roles", {
  id: autoId(),
  name: line().notNull().unique(),
  slug: line().notNull().unique(),
  description: text(),
  isActive: boolean("is_active").notNull().default(true),
});

export const permissions = mysqlTable("permissions", {
  id: autoId(),
  name: line().notNull().unique(),
  slug: line().notNull().unique(),
  group: line(),
  description: text(),
});

export const roleUsers = mysqlTable("role_user", {
  userId: id("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  roleId: id("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
});

export const permissionRoles = mysqlTable("permission_role", {
  roleId: id("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
  permissionId: id("permission_id").notNull().references(() => permissions.id, { onDelete: "cascade" }),
});

export const menus = mysqlTable("menus", {
  id: autoId(),
  parentId: id("parent_id").references((): AnyMySqlColumn => menus.id, { onDelete: "set null" }),
  permissionId: id("permission_id").references(() => permissions.id, { onDelete: "set null" }),
  title: line().notNull(),
  slug: line().notNull().unique(),
  route: line(),
  url: line(),
  icon: line(),
  sortOrder: int("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
});

export const menuRoles = mysqlTable("menu_role", {
  menuId: id("menu_id").notNull().references(() => menus.id, { onDelete: "cascade" }),
  roleId: id("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
});
