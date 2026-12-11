import { asc, eq } from "drizzle-orm";
import { permissionRoles, permissions, roles, roleUsers } from "../db/access-schema";
import { database } from "../db/client";
import { auth } from "./server";

type User = { id: string; name: string; email: string; legacyEmail?: string | null };

export function legacyProfile(user: User) {
  return { id: Number(user.id), name: user.name, email: user.legacyEmail ?? user.email };
}

export async function getAccess(userId: string) {
  const rows = await database().select({
    role: roles.slug,
    permission: permissions.slug,
    permissionName: permissions.name,
  }).from(roleUsers)
    .innerJoin(roles, eq(roleUsers.roleId, roles.id))
    .leftJoin(permissionRoles, eq(roles.id, permissionRoles.roleId))
    .leftJoin(permissions, eq(permissionRoles.permissionId, permissions.id))
    .where(eq(roleUsers.userId, userId))
    .orderBy(asc(roles.id), asc(permissions.id));

  return {
    roles: [...new Set(rows.map((row) => row.role))],
    permissions: [...new Set(rows.flatMap((row) => row.permission === null ? [] : [row.permission]))],
    hasPermission: (permission: string) => rows.some((row) => row.permission === permission || row.permissionName === permission),
  };
}

export async function getSession(headers: Headers) {
  return auth().api.getSession({ headers, query: { disableRefresh: true } });
}
