import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { verifyAccessAdmin } from "./access-admin";
import { promisify } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { and, eq } from "drizzle-orm";
import { pgTable, text } from "drizzle-orm/pg-core";
import next from "next";
import { roleUsers, users } from "../src/db/access-schema";
import { connectDatabase } from "../src/db/client";
import { contentTables, replaceContent } from "../src/db/import-content";
import { verifyMediaAndAi } from "./media-ai";
import { verifyPublicationAndExport } from "./publication-export";

const fixture = (name: string) => readFile(new URL(`../../tests/Fixtures/${name}.json`, import.meta.url), "utf8")
  .then((json) => JSON.parse(json));

test("imports Laravel snapshots and serves compatible content, sessions, and dashboard access", async (t) => {
  const source = await fixture("api-contract") as Record<string, Record<string, unknown>[]>;
  const cases = await fixture("api-content-responses") as { path: string; status: number; body: unknown }[];
  const snapshot = Object.fromEntries(Object.keys(contentTables).map((name) => [name, source[name] ?? []]));
  snapshot.categories = [{ id: 41, name: "Web", slug: "web", type: "service" }];
  snapshot.services[1].category_id = 41;

  const pg = await PGlite.create({ extensions: { unaccent } });
  const socket = new PGLiteSocketServer({ db: pg, host: "127.0.0.1", port: 0, maxConnections: 8 });
  await socket.start();
  t.after(async () => { await socket.stop(); await pg.close(); });

  const url = `postgresql://postgres:postgres@${socket.getServerConn()}/postgres?sslmode=disable`;
  const cliEnv = { ...process.env, DATABASE_URL: url };
  const run = (args: string[]) => promisify(execFile)(process.execPath, args, { env: cliEnv });
  const { db, pool } = connectDatabase(url);
  try {
    await run(["node_modules/drizzle-kit/bin.cjs", "migrate"]);
    const directory = await mkdtemp(join(tmpdir(), "cms-api-contract-"));
    try {
      const snapshotPath = join(directory, "snapshot.json");
      await writeFile(snapshotPath, JSON.stringify(snapshot));
      await run(["--import", "tsx", "scripts/import-content.ts", "replace", snapshotPath]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
    await replaceContent(db, snapshot);
    const invalid = { ...snapshot, blog_post_tags: [{ ...snapshot.blog_post_tags[0], blog_post_id: "missing" }] };
    await assert.rejects(replaceContent(db, invalid));
    const { rows } = await pool.query("select id, category_id from services where id = $1", ["service-2"]);
    assert.deepEqual(rows, [{ id: "service-2", category_id: "41" }]);
    const inserted = await pool.query("insert into categories (name, slug, type) values ('Other', 'other', 'service') returning id");
    assert.equal(inserted.rows[0].id, "42");

    const accessImport = run(["--import", "tsx", "scripts/import-access.ts", "replace"]);
    accessImport.child.stdin!.end(JSON.stringify({
      ...source,
      users: [{ ...source.users[0], email_verified_at: "2026-01-02 03:04:05", password: "$2y$04$2cz0cTs2AtkqiV2tF7I/u..kvMbMUjZIvFhiZ9BDD0VuZYOll8GLG" }],
      roles: [...source.roles, { id: 2, name: "Dashboard reader", slug: "dashboard-reader" }],
      permissions: [...source.permissions, { id: 2, name: "View dashboard", slug: "dashboard.view" }],
      permission_role: [...source.permission_role, { role_id: 2, permission_id: 2 }, { role_id: 2, permission_id: 1 }],
    }));
    await accessImport;

    // Warm the same client with the user schema from before the verification timestamp was added.
    const previousUsers = pgTable("auth_users", { id: text().primaryKey() });
    assert.deepEqual(await db.select().from(previousUsers), [{ id: "7" }]);
    const [importedUser] = await db.select({ legacyEmailVerifiedAt: users.legacyEmailVerifiedAt })
      .from(users).where(eq(users.id, "7"));
    assert.equal(importedUser.legacyEmailVerifiedAt?.toISOString(), "2026-01-02T03:04:05.000Z");
  } finally {
    await pool.end();
  }

  const previousUrl = process.env.DATABASE_URL;
  const previousAuthUrl = process.env.BETTER_AUTH_URL;
  const previousSecret = process.env.BETTER_AUTH_SECRET;
  process.env.DATABASE_URL = url;
  process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("base64");
  const app = next({ dev: false, quiet: true });
  await app.prepare();
  const server = createServer(app.getRequestHandler());
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await app.close();
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
    if (previousAuthUrl === undefined) delete process.env.BETTER_AUTH_URL;
    else process.env.BETTER_AUTH_URL = previousAuthUrl;
    if (previousSecret === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = previousSecret;
  });
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.BETTER_AUTH_URL = origin;

  for (const { path, status, body } of cases) {
    const response = await fetch(origin + path, { headers: { Origin: "https://landing.example.test" } });
    assert.equal(response.status, status, path);
    assert.equal(response.headers.get("access-control-allow-origin"), "*", path);
    assert.deepEqual(await response.json(), body, path);
  }

  const preflight = await fetch(origin + "/api/services", {
    method: "OPTIONS",
    headers: { Origin: "https://landing.example.test", "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "content-type" },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-methods"), "GET");
  assert.equal(preflight.headers.get("access-control-allow-headers"), "content-type");

  const accented = await fetch(origin + "/api/services?search=c%C3%B3ntract&category=WEB");
  assert.equal(accented.status, 200);
  assert.equal((await accented.json()).data[0].id, "service-2");

  const user = { id: 7, name: "Contract Editor", email: "editor@example.test" };
  const unauthenticated = { message: "Unauthenticated." };
  const loginSuccess = { success: true, message: "Login successful.", data: { user } };
  const credentials = { email: user.email, password: source.users[0].password };
  const jsonHeaders = { "Content-Type": "application/json", Origin: origin, "X-Forwarded-For": "192.0.2.10" };
  const postLogin = (body: object, requestOrigin = origin) => fetch(origin + "/api/auth/login", {
    method: "POST", headers: { ...jsonHeaders, Origin: requestOrigin }, body: JSON.stringify(body),
  });
  const me = (cookie?: string) => fetch(origin + "/api/auth/me", { headers: cookie ? { Cookie: cookie } : {} });
  const logout = (cookie?: string, requestOrigin = origin) => fetch(origin + "/api/auth/logout", {
    method: "POST", headers: { Origin: requestOrigin, ...(cookie ? { Cookie: cookie } : {}) },
  });
  const dashboard = (cookie?: string) => fetch(origin + "/internal/dashboard", {
    redirect: "manual", headers: cookie ? { Cookie: cookie } : {},
  });
  async function expectJson(response: Response, status: number, payload: unknown) {
    const body = await response.json();
    assert.equal(response.status, status, JSON.stringify(body));
    assert.deepEqual(body, payload);
  }

  const loginPage = await fetch(origin + "/login");
  assert.equal(loginPage.status, 200);
  assert.match(await loginPage.text(), /autocomplete="current-password"/i);
  const guest = await dashboard();
  assert.equal(guest.status, 307);
  assert.equal(guest.headers.get("location"), "/login");
  await expectJson(await me(), 401, unauthenticated);
  await expectJson(await logout(), 401, unauthenticated);

  await expectJson(await postLogin({ email: "invalid" }), 422, {
    message: "The email field must be a valid email address. (and 1 more error)",
    errors: { email: ["The email field must be a valid email address."], password: ["The password field is required."] },
  });
  await expectJson(await postLogin({ ...credentials, password: "wrong" }), 422, {
    message: "Email atau password tidak valid.", errors: { email: ["Email atau password tidak valid."] },
  });
  await expectJson(await postLogin(credentials, "https://untrusted.example.test"), 403, { message: "Forbidden." });

  const login = await postLogin({ ...credentials, remember: "1" });
  await expectJson(login, 200, loginSuccess);
  const loginCookies = login.headers.getSetCookie();
  const sessionCookie = loginCookies.find((cookie) => cookie.startsWith("cms.session_token="));
  assert.ok(sessionCookie, "login sets an opaque session cookie");
  assert.match(sessionCookie, /HttpOnly/i);
  assert.match(sessionCookie, /SameSite=Lax/i);
  assert.match(sessionCookie, /Max-Age=\d+/i);
  const cookie = loginCookies.map((value) => value.split(";", 1)[0]).join("; ");

  const signedInLoginPage = await fetch(origin + "/login", { headers: { Cookie: cookie }, redirect: "manual" });
  assert.equal(signedInLoginPage.status, 307);
  assert.equal(signedInLoginPage.headers.get("location"), "/internal/dashboard");

  await expectJson(await me(), 401, unauthenticated);
  await expectJson(await me(cookie), 200, {
    success: true, message: "Authenticated user fetched successfully.",
    data: { ...user, roles: ["editor"], permissions: ["blog.manage"] },
  });
  const blockedPublication = await fetch(origin + "/api/admin/content/service", {
    method: "PATCH", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ id: "service-2", updated_at: null, status: "published" }),
  });
  await expectJson(blockedPublication, 403, { message: "Forbidden." });
  const forbidden = await dashboard(cookie);
  assert.equal(forbidden.status, 403);
  assert.match(await forbidden.text(), /Akses ditolak/);

  const admin = connectDatabase(url);
  try {
    await admin.db.insert(roleUsers).values({ userId: "7", roleId: 2 });
    await expectJson(await me(cookie), 200, {
      success: true, message: "Authenticated user fetched successfully.",
      data: { ...user, roles: ["editor", "dashboard-reader"], permissions: ["blog.manage", "dashboard.view"] },
    });
    const allowed = await dashboard(cookie);
    const html = await allowed.text();
    assert.equal(allowed.status, 200, "dashboard must render after granting dashboard.view");
    assert.match(html, /Contract Editor/);
    assert.match(html, /Artikel blog<\/dt><dd>3<\/dd>/);
    await admin.db.delete(roleUsers).where(and(eq(roleUsers.userId, "7"), eq(roleUsers.roleId, 2)));
    assert.equal((await dashboard(cookie)).status, 403);
  } finally {
    await admin.pool.end();
  }

  await expectJson(await logout(cookie, "https://untrusted.example.test"), 403, { message: "Forbidden." });
  const signedOut = await logout(cookie);
  await expectJson(signedOut, 200, { success: true, message: "Logout successful." });
  assert.ok(signedOut.headers.getSetCookie().some((value) => /^cms\.session_token=;.*Max-Age=0/i.test(value)));
  await expectJson(await me(cookie), 401, unauthenticated);
  assert.equal((await dashboard(cookie)).status, 307);

  const formLogin = await fetch(origin + "/api/auth/login", {
    method: "POST", headers: { Origin: origin },
    body: new URLSearchParams({ email: user.email, password: String(credentials.password) }),
  });
  await expectJson(formLogin, 200, loginSuccess);
  const browserSession = formLogin.headers.getSetCookie().find((value) => value.startsWith("cms.session_token="));
  assert.ok(browserSession);
  assert.doesNotMatch(browserSession, /Max-Age=/i);

  const mediaDirectory = await mkdtemp(join(tmpdir(), "cms-media-contract-"));
  const browserCookies = formLogin.headers.getSetCookie().map((value) => value.split(";", 1)[0]).join("; ");
  try {
    await t.test("migrates images, uploads directly, streams AI and saves a private draft", async () => {
      await verifyMediaAndAi(origin, url, browserCookies, mediaDirectory);
    });
  } finally {
    await rm(mediaDirectory, { recursive: true, force: true });
  }
  await t.test("publishes and edits content through Next.js and restores its snapshots", async () => {
    await verifyPublicationAndExport(origin, url, browserCookies);
  });
  await t.test("manages roles, permissions, menus, and passwords with legacy auth cookies", async () => {
    await verifyAccessAdmin(origin, url, browserCookies, { email: user.email, password: String(credentials.password) });
  });
});
