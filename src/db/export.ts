import { and, asc, eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { decryptAiKey } from "../ai/config";
import { accounts, menus, menuRoles, permissions, permissionRoles, roles, roleUsers, users } from "./access-schema";
import { contentTables } from "./import-content";
import { aiConfigs, mediaRedirects } from "./media-ai-schema";

const readSnapshot = { isolationLevel: "repeatable read", accessMode: "read only" } as const;

export async function exportContent(db: NodePgDatabase) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local time zone 'UTC'`);
    const snapshot: Record<string, unknown[]> = {};
    for (const [name, table] of Object.entries(contentTables)) {
      const rows = await tx.select().from(table).orderBy(asc(table.id));
      snapshot[name] = rows.map((row) => {
        const values: Record<string, unknown> = { ...row };
        for (const column of ["created_at", "updated_at", "published_at"]) {
          const timestamp = values[column];
          if (typeof timestamp === "string") values[column] = timestamp.replace(/\+00(?::00)?$/, "");
        }
        return values;
      });
    }
    snapshot.media_redirects = await tx.select().from(mediaRedirects).orderBy(asc(mediaRedirects.path));
    return snapshot;
  }, readSnapshot);
}

function legacyId(id: string) {
  const number = Number(id);
  if (!Number.isSafeInteger(number) || number < 1 || String(number) !== id) {
    throw new Error("User ID cannot be represented in a legacy access snapshot.");
  }
  return number;
}

export async function exportAccess(db: NodePgDatabase) {
  return db.transaction(async (tx) => {
    const records = await tx.select({
      id: users.id, name: users.name, email: users.email, legacy_email: users.legacyEmail,
      email_verified: users.emailVerified, email_verified_at: users.legacyEmailVerifiedAt,
      password: accounts.password,
    }).from(users).leftJoin(accounts,
      and(eq(accounts.userId, users.id), eq(accounts.accountId, users.id), eq(accounts.providerId, "credential")))
      .orderBy(asc(users.id));
    const legacyUsers = records.map(({ id, name, email, legacy_email, email_verified, email_verified_at, password }) => {
      if (!password) throw new Error("User is missing a password credential.");
      return { id: legacyId(id), name, email: legacy_email ?? email, email_verified,
        email_verified_at: email_verified_at?.toISOString().replace("T", " ").replace(/(?:\.000)?Z$/, "") ?? null, password };
    }).sort((a, b) => a.id - b.id);
    const legacyRoles = await tx.select({
      id: roles.id, name: roles.name, slug: roles.slug, description: roles.description, is_active: roles.isActive,
    }).from(roles).orderBy(asc(roles.id));
    const legacyPermissions = await tx.select().from(permissions).orderBy(asc(permissions.id));
    const userRoles = await tx.select({ user_id: roleUsers.userId, role_id: roleUsers.roleId })
      .from(roleUsers).orderBy(asc(roleUsers.userId), asc(roleUsers.roleId));
    const rolePermissions = await tx.select({ role_id: permissionRoles.roleId, permission_id: permissionRoles.permissionId })
      .from(permissionRoles).orderBy(asc(permissionRoles.roleId), asc(permissionRoles.permissionId));
    const menuRecords = await tx.select({
      id: menus.id, parent_id: menus.parentId, permission_id: menus.permissionId, title: menus.title,
      slug: menus.slug, route: menus.route, url: menus.url, icon: menus.icon,
      sort_order: menus.sortOrder, is_active: menus.isActive,
    }).from(menus).orderBy(asc(menus.id));
    const rolesByMenu = await tx.select({ menu_id: menuRoles.menuId, role_id: menuRoles.roleId })
      .from(menuRoles).orderBy(asc(menuRoles.menuId), asc(menuRoles.roleId));
    return {
      users: legacyUsers, roles: legacyRoles, permissions: legacyPermissions,
      role_user: userRoles.map((row) => ({ ...row, user_id: legacyId(row.user_id) }))
        .sort((a, b) => a.user_id - b.user_id || a.role_id - b.role_id),
      permission_role: rolePermissions,
      menus: menuRecords, menu_role: rolesByMenu,
    };
  }, readSnapshot);
}

export async function exportAi(db: NodePgDatabase) {
  const rows = await db.select().from(aiConfigs).orderBy(asc(aiConfigs.id));
  return rows.map((row) => ({
    id: row.id, model_name: row.name, base_url: row.baseUrl, api_key: decryptAiKey(row.encryptedKey),
  }));
}
