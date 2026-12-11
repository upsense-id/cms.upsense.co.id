import { asc, eq } from "drizzle-orm";
import type { z } from "zod";
import { accessForms, menuTarget } from "../auth/access-admin";
import type { getAccess } from "../auth/access";
import { menuRoles, menus, permissionRoles, permissions, roles } from "./access-schema";
import { database } from "./client";

export async function accessCatalog() {
  const db = database();
  return {
    roles: await db.select().from(roles).orderBy(asc(roles.name)),
    permissions: await db.select().from(permissions).orderBy(asc(permissions.group), asc(permissions.name)),
    menus: await db.select().from(menus).orderBy(asc(menus.sortOrder), asc(menus.title)),
    menuRoles: await db.select().from(menuRoles),
    permissionRoles: await db.select().from(permissionRoles),
  };
}

export class InvalidMenuParent extends Error {}
type RoleInput = z.output<typeof accessForms.roles>;
type PermissionInput = z.output<typeof accessForms.permissions>;
type MenuInput = z.output<typeof accessForms.menus>;

export async function saveRole({ permissionIds, menuIds, ...fields }: RoleInput, id: number | null) {
  return database().transaction(async (tx) => {
    if (id === null) {
      const [created] = await tx.insert(roles).values(fields).$returningId();
      id = created.id;
    } else {
      await tx.update(roles).set(fields).where(eq(roles.id, id));
    }
    const [role] = await tx.select().from(roles).where(eq(roles.id, id));
    if (!role) return null;
    await tx.delete(permissionRoles).where(eq(permissionRoles.roleId, role.id));
    await tx.delete(menuRoles).where(eq(menuRoles.roleId, role.id));
    if (permissionIds.length) await tx.insert(permissionRoles).values(permissionIds.map((permissionId) => ({ permissionId, roleId: role.id })));
    if (menuIds.length) await tx.insert(menuRoles).values(menuIds.map((menuId) => ({ menuId, roleId: role.id })));
    return role;
  });
}

export async function savePermission(fields: PermissionInput, id: number | null) {
  return database().transaction(async (tx) => {
    if (id === null) {
      const [created] = await tx.insert(permissions).values(fields).$returningId();
      id = created.id;
    } else {
      await tx.update(permissions).set(fields).where(eq(permissions.id, id));
    }
    const [row] = await tx.select().from(permissions).where(eq(permissions.id, id));
    return row;
  });
}

export async function saveMenu({ roleIds, ...fields }: MenuInput, id: number | null) {
  return database().transaction(async (tx) => {
    // Serialize changes to the parent tree so concurrent edits cannot introduce a cycle.
    const rows = await tx.select({ id: menus.id, parentId: menus.parentId }).from(menus).orderBy(asc(menus.id)).for("update");
    if (fields.parentId !== null) {
      const parents = new Map(rows.map((row) => [row.id, row.parentId]));
      const seen = new Set(id === null ? [] : [id]);
      let parent: number | null = fields.parentId;
      while (parent !== null) {
        if (seen.has(parent) || !parents.has(parent)) throw new InvalidMenuParent();
        seen.add(parent);
        parent = parents.get(parent) ?? null;
      }
    }
    if (id === null) {
      const [created] = await tx.insert(menus).values(fields).$returningId();
      id = created.id;
    } else {
      await tx.update(menus).set(fields).where(eq(menus.id, id));
    }
    const [menu] = await tx.select().from(menus).where(eq(menus.id, id));
    if (!menu) return null;
    await tx.delete(menuRoles).where(eq(menuRoles.menuId, menu.id));
    if (roleIds.length) await tx.insert(menuRoles).values(roleIds.map((roleId) => ({ roleId, menuId: menu.id })));
    return menu;
  });
}

export type NavMenu = { id: number; title: string; href: string | null; children: NavMenu[] };

export async function navigationMenus(access: Awaited<ReturnType<typeof getAccess>>) {
  const db = database();
  const rows = await db.select({ menu: menus, permission: permissions.slug })
    .from(menus).leftJoin(permissions, eq(menus.permissionId, permissions.id)).orderBy(asc(menus.sortOrder), asc(menus.title));
  const assignments = await db.select({ menuId: menuRoles.menuId, role: roles.slug })
    .from(menuRoles).innerJoin(roles, eq(menuRoles.roleId, roles.id));
  const assignedRoles = new Map<number, Set<string>>();
  for (const { menuId, role } of assignments) {
    if (!assignedRoles.has(menuId)) assignedRoles.set(menuId, new Set());
    assignedRoles.get(menuId)!.add(role);
  }
  const byParent = new Map<number | null, typeof rows>();
  for (const row of rows) {
    const { menu, permission } = row;
    if (!menu.isActive || (permission !== null && !access.permissions.includes(permission))) continue;
    const assigned = assignedRoles.get(menu.id);
    if (assigned && !access.roles.includes("super-admin") && !access.roles.some((role) => assigned.has(role))) continue;
    if (!byParent.has(menu.parentId)) byParent.set(menu.parentId, []);
    byParent.get(menu.parentId)!.push(row);
  }
  function branch(parent: number | null): NavMenu[] {
    return (byParent.get(parent) ?? []).flatMap(({ menu }) => {
      const children = branch(menu.id);
      const target = menuTarget(menu.route, menu.url);
      const href = target && (!target.permission || access.hasPermission(target.permission)) ? target.href : null;
      return href || children.length ? [{ id: menu.id, title: menu.title, href, children }] : [];
    });
  }
  return { configured: rows.length > 0, items: branch(null) };
}
