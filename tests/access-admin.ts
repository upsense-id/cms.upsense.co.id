import assert from "node:assert/strict";
import { exportAccess } from "../src/db/export";
import { importMenus, replaceAccess } from "../src/db/import-access";
import { connectDatabase } from "../src/db/client";
import { accounts, permissions, permissionRoles, roleUsers, users } from "../src/db/access-schema";

export async function verifyAccessAdmin(origin: string, url: string, cookie: string, credentials: { email: string; password: string }) {
  const { db, pool } = connectDatabase(url);
  const api = "/api/admin/access/";
  const auth = "/api/auth/";
  const menu = {
    title: "Kontrak navigasi", slug: "contract-navigation", route: null, url: null, icon: null,
    parentId: null, permissionId: null, sortOrder: 0, isActive: true, roleIds: [],
  };
  const permission = { name: "Contract access", slug: "contract.access", description: null, group: "Integration" };
  const role = { name: "Contract role", slug: "contract-role", description: null, isActive: true, permissionIds: [], menuIds: [] };

  function get(path: string, session = cookie) {
    return fetch(origin + path, { headers: { Cookie: session }, redirect: "manual" });
  }

  function post(path: string, body?: object, { session = cookie, site = origin, method = "POST", ip = "192.0.2.90" } = {}) {
    return fetch(origin + path, { method, headers: {
      Cookie: session, Origin: site, "Content-Type": "application/json", "X-Forwarded-For": ip,
    }, body: body && JSON.stringify(body) });
  }

  async function json(response: Response, status: number) {
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    return result;
  }
  function cookieFrom(response: Response) {
    return response.headers.getSetCookie().map((value) => value.split(";", 1)[0]).join("; ");
  }
  let clientNumber = 91;
  async function signIn(email: string, password: string, status = 200) {
    const response = await post(auth + "login", { email, password }, { session: "", ip: "192.0.2." + clientNumber++ });
    await json(response, status);
    return cookieFrom(response);
  }
  const passwordRequest = "/api/admin/password";
  const nextPassword = "New integration password 2026";
  const passwordData = { current_password: credentials.password, password: nextPassword, password_confirmation: nextPassword };

  try {
    const [menuManage] = await db.insert(permissions).values({ name: "Manage menus", slug: "menu.manage" }).returning();
    await db.insert(permissionRoles).values({ roleId: 1, permissionId: menuManage.id });
    await db.insert(roleUsers).values({ userId: "7", roleId: 2 });
    const initial = await exportAccess(db);
    // The menus-only cutover can run against an existing Next.js database with live sessions.
    const imported = { ...initial,
      menus: [{ id: 40, title: "Legacy blog", slug: "legacy-blog", url: "/internal/blog-posts?source=menu", permission_id: 1 }],
      menu_role: [{ menu_id: 40, role_id: 1 }],
    };
    assert.equal(await importMenus(db, imported), 1);
    await assert.rejects(importMenus(db, imported), /already has menus/);
    assert.equal((await get(auth + "me")).status, 200);
    const firstDashboard = await get("/internal/dashboard");
    assert.equal(firstDashboard.status, 200);
    assert.match(await firstDashboard.text(), /<a\b[^>]*href="\/internal\/content\/blog\?source=menu"[^>]*>(?:(?!<\/a>)[\s\S])*Legacy blog<\/span>/);

    const restricted = { id: "8", name: "Dashboard Reader", email: "reader@example.test" };
    await db.insert(users).values(restricted);
    await db.insert(accounts).values({ id: restricted.id, userId: restricted.id, providerId: "credential",
      accountId: restricted.id, password: initial.users[0].password });
    await db.insert(roleUsers).values({ userId: restricted.id, roleId: 2 });
    const limitedCookie = await signIn(restricted.email, credentials.password);
    assert.doesNotMatch(await (await get("/internal/dashboard", limitedCookie)).text(), /Legacy blog/);

    for (const [kind, input] of [["roles", role], ["permissions", permission], ["menus", menu]] as const) {
      assert.equal((await get(`/internal/${kind}`, "")).status, 307);
      assert.equal((await get(`/internal/${kind}`, limitedCookie)).status, 403);
      const page = await get(`/internal/${kind}`);
      assert.equal(page.status, 200);
      assert.match(await page.text(), /name="slug"/);
      await json(await post(api + kind, input, { session: limitedCookie }), 403);
    }
    await json(await post(api + "menus", menu, { site: "https://untrusted.example.test" }), 403);
    await json(await post(api + "menus", { ...menu, url: "javascript:void(0)" }), 422);
    await json(await post(api + "menus", { ...menu, url: "//untrusted.example.test" }), 422);
    const { id: parentId } = await json(await post(api + "menus", menu), 201);
    assert.ok(parentId > 40);
    const { id: permissionId } = await json(await post(api + "permissions", permission), 201);
    await json(await post(api + "permissions", permission), 409);
    const child = { ...menu, title: "Tautan kontrak", slug: "contract-child", route: "internal.dashboard", parentId, permissionId };
    const { id: menuId } = await json(await post(api + "menus", child), 201);
    await json(await post(api + "menus?id=" + parentId, { ...menu, parentId: menuId }, { method: "PATCH" }), 422);
    const { id: roleId } = await json(await post(api + "roles", { ...role, menuIds: [parentId, menuId] }), 201);
    await db.insert(roleUsers).values({ userId: "7", roleId });

    assert.doesNotMatch(await (await get("/internal/dashboard")).text(), /Tautan kontrak/);
    const roleUrl = api + "roles?id=" + roleId;
    await json(await post(roleUrl, { ...role, menuIds: [parentId, menuId], permissionIds: [999999] }, { method: "PATCH" }), 422);
    await json(await post(roleUrl, { ...role, menuIds: [parentId, menuId], permissionIds: [permissionId], isActive: false },
      { method: "PATCH" }), 200);
    const profile = await json(await get(auth + "me"), 200);
    assert.ok(profile.data.roles.includes(role.slug));
    assert.ok(profile.data.permissions.includes(permission.slug));
    const edited = await get("/internal/roles?edit=" + roleId);
    assert.equal(edited.status, 200);
    assert.match(await edited.text(), /value="Contract role"/);
    assert.match(await (await get("/internal/dashboard")).text(), /Tautan kontrak/);
    assert.doesNotMatch(await (await get("/internal/dashboard", limitedCookie)).text(), /Tautan kontrak/);
    await json(await post(api + "menus?id=" + menuId, { ...child, title: "Tautan nonaktif", isActive: false, roleIds: [roleId] },
      { method: "PATCH" }), 200);
    assert.doesNotMatch(await (await get("/internal/dashboard")).text(), /Tautan nonaktif/);
    await json(await post(api + "permissions?id=" + permissionId, { ...permission, slug: "contract.changed" }, { method: "PATCH" }), 200);
    assert.ok((await json(await get(auth + "me"), 200)).data.permissions.includes("contract.changed"));

    assert.equal((await get("/internal/password", "")).status, 307);
    const passwordPage = await get("/internal/password", limitedCookie);
    assert.equal(passwordPage.status, 200);
    assert.match(await passwordPage.text(), /autocomplete="current-password"/i);
    await json(await post(passwordRequest, passwordData, { session: "" }), 401);
    await json(await post(passwordRequest, passwordData, { site: "https://untrusted.example.test" }), 403);
    const mismatch = await json(await post(passwordRequest, { ...passwordData, password_confirmation: "different" }), 422);
    assert.deepEqual(mismatch.errors, { password_confirmation: ["Konfirmasi harus sama dengan password baru."] });
    const wrongPassword = await json(await post(passwordRequest, { ...passwordData, current_password: "wrong" },
      { session: limitedCookie }), 422);
    assert.equal(wrongPassword.message, "Password lama tidak cocok.");
    assert.deepEqual(wrongPassword.errors, { current_password: ["Password lama tidak cocok."] });
    const secondSession = await signIn(restricted.email, credentials.password);
    const changed = await post(passwordRequest, passwordData, { session: limitedCookie });
    await json(changed, 200);
    assert.equal((await get(auth + "me", limitedCookie)).status, 200);
    assert.equal((await get(auth + "me", secondSession)).status, 200);
    await signIn(restricted.email, credentials.password, 422);
    const fresh = await signIn(restricted.email, nextPassword);
    await json(await post(auth + "logout", undefined, { session: fresh }), 200);
    await json(await get(auth + "me", fresh), 401);

    const exported = await exportAccess(db);
    assert.deepEqual(exported.menu_role.filter((item) => item.role_id === roleId), [
      { menu_id: parentId, role_id: roleId }, { menu_id: menuId, role_id: roleId },
    ]);
    assert.equal(exported.menus.find((item) => item.id === menuId)?.parent_id, parentId);
    await json(await post(roleUrl, undefined, { method: "DELETE" }), 200);
    assert.ok(!(await json(await get(auth + "me"), 200)).data.roles.includes(role.slug));
    await json(await post(api + "permissions?id=" + permissionId, undefined, { method: "DELETE" }), 200);
    await json(await post(api + "menus?id=" + parentId, undefined, { method: "DELETE" }), 200);
    const removed = await exportAccess(db);
    const detachedMenu = removed.menus.find((item) => item.id === menuId);
    assert.equal(detachedMenu?.parent_id, null);
    assert.equal(detachedMenu?.permission_id, null);
    await json(await post(api + "menus?id=" + menuId, undefined, { method: "DELETE" }), 200);

    // Restore last, since a full access snapshot replaces test sessions.
    await replaceAccess(db, exported);
    assert.deepEqual(await exportAccess(db), exported);
    assert.ok(await signIn(restricted.email, nextPassword));
  } finally {
    await pool.end();
  }
}
