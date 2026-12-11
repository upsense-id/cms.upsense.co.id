import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { z } from "zod";
import { accounts, menus, menuRoles, permissions, permissionRoles, roles, roleUsers, sessions, users, verification } from "./access-schema";

const id = z.number().int().positive();
const optionalText = z.string().nullish();
const active = z.union([z.boolean(), z.literal(0), z.literal(1)]).default(true);
const snapshotSchema = z.object({
  users: z.array(z.object({
    id, name: z.string(), email: z.email(), email_verified_at: optionalText,
    email_verified: z.boolean().optional(),
    password: z.string().regex(/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/),
  })),
  roles: z.array(z.object({
    id, name: z.string(), slug: z.string(), description: optionalText,
    is_active: active,
  })),
  permissions: z.array(z.object({
    id, name: z.string(), slug: z.string(), group: optionalText, description: optionalText,
  })),
  role_user: z.array(z.object({ user_id: id, role_id: id })),
  permission_role: z.array(z.object({ permission_id: id, role_id: id })),
  menus: z.array(z.object({
    id, parent_id: id.nullish(), permission_id: id.nullish(), title: z.string(), slug: z.string(),
    route: optionalText, url: optionalText, icon: optionalText, sort_order: z.number().int().default(0), is_active: active,
  })).default([]),
  menu_role: z.array(z.object({ menu_id: id, role_id: id })).default([]),
});

type Snapshot = z.infer<typeof snapshotSchema>;

async function insertMenus(db: NodePgDatabase, snapshot: Snapshot) {
  if (snapshot.menus.length) {
    await db.insert(menus).values(snapshot.menus.map(({ parent_id, permission_id, sort_order, is_active, ...row }) => ({
      ...row, parentId: parent_id, permissionId: permission_id, sortOrder: sort_order, isActive: Boolean(is_active),
    })));
    await db.execute(sql`
      select setval(pg_get_serial_sequence('menus', 'id'), max(id)) from ${menus}
    `);
  }
  if (snapshot.menu_role.length) {
    await db.insert(menuRoles).values(snapshot.menu_role.map(({ menu_id, role_id }) => ({ menuId: menu_id, roleId: role_id })));
  }
}

export async function importMenus(db: NodePgDatabase, source: unknown) {
  const snapshot = snapshotSchema.parse(source);
  return db.transaction(async (tx) => {
    await tx.execute(sql`lock table ${menus} in share row exclusive mode`);
    if ((await tx.select({ id: menus.id }).from(menus).limit(1)).length) {
      throw new Error("The target already has menus.");
    }
    const roleSlugs = new Map((await tx.select().from(roles)).map((row) => [row.id, row.slug]));
    const permissionSlugs = new Map((await tx.select().from(permissions)).map((row) => [row.id, row.slug]));
    const legacyRoles = new Map(snapshot.roles.map((row) => [row.id, row.slug]));
    const legacyPermissions = new Map(snapshot.permissions.map((row) => [row.id, row.slug]));
    for (const { role_id } of snapshot.menu_role) {
      if (!roleSlugs.has(role_id) || roleSlugs.get(role_id) !== legacyRoles.get(role_id)) throw new Error("Menu role mismatch.");
    }
    for (const { permission_id } of snapshot.menus) {
      if (permission_id != null && (!permissionSlugs.has(permission_id) ||
        permissionSlugs.get(permission_id) !== legacyPermissions.get(permission_id))) throw new Error("Menu permission mismatch.");
    }
    await insertMenus(tx, snapshot);
    return snapshot.menus.length;
  });
}

export async function replaceAccess(db: NodePgDatabase, source: unknown) {
  const parsed = snapshotSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error("Invalid Laravel access snapshot. Expected user records with bcrypt hashes and valid role assignments.");
  }
  const snapshot = parsed.data;

  await db.transaction(async (tx) => {
    await tx.execute(sql`
      truncate table ${sessions}, ${verification}, ${accounts}, ${roleUsers},
        ${permissionRoles}, ${menuRoles}, ${menus}, ${roles}, ${permissions}, ${users} restart identity
    `);
    if (snapshot.users.length) {
      await tx.insert(users).values(snapshot.users.map((row) => ({
        id: String(row.id),
        name: row.name,
        email: row.email.toLowerCase(),
        legacyEmail: row.email,
        emailVerified: row.email_verified ?? Boolean(row.email_verified_at),
        legacyEmailVerifiedAt: row.email_verified_at
          ? new Date(row.email_verified_at.includes("T") ? row.email_verified_at : row.email_verified_at.replace(" ", "T") + "Z")
          : null,
      })));
      await tx.insert(accounts).values(snapshot.users.map((row) => ({
        id: String(row.id),
        userId: String(row.id),
        accountId: String(row.id),
        providerId: "credential",
        password: row.password,
      })));
    }
    if (snapshot.roles.length) {
      await tx.insert(roles).values(snapshot.roles.map(({ is_active, ...role }) => ({ ...role, isActive: Boolean(is_active) })));
    }
    if (snapshot.permissions.length) await tx.insert(permissions).values(snapshot.permissions);
    if (snapshot.role_user.length) {
      await tx.insert(roleUsers).values(snapshot.role_user.map((row) => ({ userId: String(row.user_id), roleId: row.role_id })));
    }
    if (snapshot.permission_role.length) {
      await tx.insert(permissionRoles).values(snapshot.permission_role.map((row) => ({
        roleId: row.role_id, permissionId: row.permission_id,
      })));
    }
    await insertMenus(tx, snapshot);
    await tx.execute(sql`
      select setval(pg_get_serial_sequence('roles', 'id'), coalesce(max(id), 1), max(id) is not null) from ${roles}
    `);
    await tx.execute(sql`
      select setval(pg_get_serial_sequence('permissions', 'id'), coalesce(max(id), 1), max(id) is not null) from ${permissions}
    `);
  });

  return { users: snapshot.users.length, roles: snapshot.roles.length, permissions: snapshot.permissions.length, menus: snapshot.menus.length };
}
