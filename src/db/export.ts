import { asc } from "drizzle-orm";
import type { CmsDatabase } from "./client";
import { decryptAiKey } from "../ai/config";
import { menus, menuRoles, permissions, permissionRoles, roles, roleUsers, users } from "./access-schema";
import { contentTables } from "./import-content";
import { aiConfigs, mediaRedirects } from "./media-ai-schema";

const readSnapshot = { isolationLevel: "repeatable read", accessMode: "read only" } as const;

export async function exportContent(db: CmsDatabase) {
  return db.transaction(async (tx) => {
    const snapshot: Record<string, unknown[]> = {};
    for (const [name, table] of Object.entries(contentTables)) {
      snapshot[name] = await tx.select().from(table).orderBy(asc(table.id));
    }
    snapshot.media_redirects = await tx.select().from(mediaRedirects).orderBy(asc(mediaRedirects.path));
    return snapshot;
  }, readSnapshot);
}

export async function exportAccess(db: CmsDatabase) {
  return db.transaction(async (tx) => {
    const records = await tx.select().from(users).orderBy(asc(users.id));
    const legacyUsers = records.map(({ id, name, email, emailVerifiedAt, password }) => ({
      id, name, email, email_verified: emailVerifiedAt !== null, email_verified_at: emailVerifiedAt, password,
    }));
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
      role_user: userRoles,
      permission_role: rolePermissions,
      menus: menuRecords, menu_role: rolesByMenu,
    };
  }, readSnapshot);
}

export async function exportAi(db: CmsDatabase) {
  const rows = await db.select().from(aiConfigs).orderBy(asc(aiConfigs.id));
  return rows.map((row) => ({
    id: row.id, model_name: row.name, base_url: row.baseUrl, api_key: decryptAiKey(row.encryptedKey),
  }));
}
