import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { apiDate } from "../src/api/http";
import { encryptAiKey } from "../src/ai/config";
import { connectDatabase } from "../src/db/client";
import { exportAccess, exportAi, exportContent } from "../src/db/export";
import { replaceAccess } from "../src/db/import-access";
import { replaceContent } from "../src/db/import-content";
import { aiConfigs, mediaRedirects } from "../src/db/media-ai-schema";
import { blogPosts } from "../src/db/schema";
import { records } from "../src/content/queries";
import type { ContentKind } from "../src/content/kinds";

export async function verifyPublicationAndExport(origin: string, url: string, cookie: string) {
  const { db, pool } = connectDatabase(url);
  const call = (path: string, method = "GET", body?: object, session = cookie) => fetch(origin + path, {
    method, headers: { Cookie: session, Origin: origin, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  async function expect(response: Response, status: number) {
    assert.equal(response.status, status, response.status === status ? response.url :
      response.url + " " + (await response.text()).slice(0, 500));
    return response;
  }
  async function version(kind: ContentKind, id: string) {
    const record = records[kind];
    const [row] = await db.select({ updated_at: apiDate(record.updated) }).from(record.table)
      .where(sql`${record.id} = ${id}`);
    assert.ok(row);
    return row.updated_at;
  }
  const publish = async (kind: ContentKind, id: string, status = "published") => {
    return expect(await call("/api/admin/content/" + kind, "PATCH", { id, status, updated_at: await version(kind, id) }), 200);
  };

  try {
    const [draft] = await db.select({ id: blogPosts.id }).from(blogPosts).where(eq(blogPosts.slug, "artikel-cafe"));
    const originalVersion = await version("blog", draft.id);
    await expect(await call("/api/blog-posts/artikel-cafe"), 404);
    await expect(await call("/api/admin/content/blog", "PATCH", { id: draft.id, status: "published", updated_at: originalVersion }, ""), 401);
    const admin = await expect(await call("/internal/content/blog"), 200);
    assert.match(await admin.text(), /Artikel blog/);
    const edit = await expect(await call("/internal/content/blog/" + draft.id), 200);
    assert.match(await edit.text(), /Artikel Café|Judul Café|artikel-cafe/);

    await publish("blog", draft.id);
    const publicBlog = await (await expect(await call("/api/blog-posts/artikel-cafe"), 200)).json();
    assert.equal(publicBlog.status, "published");
    assert.match(publicBlog.published_at, /Z$/);
    assert.equal(publicBlog.content, "<p>Isi</p>");
    assert.ok(publicBlog.cover_image.startsWith("/storage/"));
    assert.deepEqual(publicBlog.tags, ["tag"]);
    assert.equal(publicBlog.ai_workspace, undefined);
    await expect(await call("/api/admin/content/blog", "PATCH", {
      id: draft.id, status: "draft", updated_at: originalVersion,
    }), 409);

    const edited = { title: "Edited Café", slug: "artikel-cafe", excerpt: "Updated.", content: "<p>Update</p><script>bad()</script>",
      author_name: "Editor", ai_workspace: "Private editor note", featured: true,
      meta_title: "New meta", meta_description: "New description", keywords: ["one"], tags: ["editing"] };
    await expect(await call("/api/admin/content/blog", "PUT", { id: draft.id,
      updated_at: await version("blog", draft.id), values: { ...edited, slug: "LATEST-POST" } }), 422);
    await expect(await call("/api/admin/content/blog", "PUT", { id: draft.id,
      updated_at: await version("blog", draft.id), values: { ...edited, slug: "latest-post" } }), 409);
    await expect(await call("/api/admin/content/blog", "PUT", {
      id: draft.id, updated_at: await version("blog", draft.id), values: edited,
    }), 200);
    const updatedBlog = await (await expect(await call("/api/blog-posts/artikel-cafe"), 200)).json();
    assert.equal(updatedBlog.published_at, publicBlog.published_at);
    assert.equal(updatedBlog.cover_image, publicBlog.cover_image);
    assert.equal(updatedBlog.content, "<p>Update</p>");
    assert.deepEqual(updatedBlog.tags, ["editing"]);
    assert.equal(updatedBlog.seo.meta_title, "New meta");
    assert.equal(updatedBlog.featured, true);
    await publish("blog", draft.id, "archived");
    await expect(await call("/api/blog-posts/artikel-cafe"), 404);
    await publish("blog", draft.id);
    const republished = await (await expect(await call("/api/blog-posts/artikel-cafe"), 200)).json();
    assert.equal(republished.published_at, publicBlog.published_at);

    const [planned] = await db.select({ id: blogPosts.id }).from(blogPosts).where(eq(blogPosts.slug, "draf-terjadwal"));
    const prior = await version("blog", planned.id);
    const draftValues = { ...edited, title: "Perubahan draf dari editor", slug: "draf-terjadwal", published_at: null };
    const unchanged = await (await expect(await call("/api/admin/content/blog", "PUT", {
      id: planned.id, updated_at: prior, values: draftValues,
    }), 200)).json();
    assert.equal(unchanged.status, "draft");
    assert.equal(unchanged.published_at, null);
    await expect(await call("/api/blog-posts/draf-terjadwal"), 404);
    const publishedValues = { ...draftValues, title: "Artikel baru terbit", publication_status: "published" };
    await expect(await call("/api/admin/content/blog", "PUT", {
      id: planned.id, updated_at: prior, values: publishedValues,
    }), 409);
    await expect(await call("/api/blog-posts/draf-terjadwal"), 404);
    const released = await (await expect(await call("/api/admin/content/blog", "PUT", {
      id: planned.id, updated_at: unchanged.updated_at, values: publishedValues,
    }), 200)).json();
    assert.equal(released.status, "published");
    assert.match(released.published_at, /Z$/);
    const visible = await (await expect(await call("/api/blog-posts/draf-terjadwal"), 200)).json();
    assert.equal(visible.title, publishedValues.title);
    assert.equal(visible.published_at, released.published_at);

    async function addCategory(type: "case-study" | "service", title: string) {
      const response = await expect(await call("/api/admin/content/category", "POST", {
        values: { title, slug: type + "-new", type, sort_order: 0, is_active: true },
      }), 201);
      return Number((await response.json()).id);
    }
    const caseCategory = await addCategory("case-study", "Publication studies");
    const serviceCategory = await addCategory("service", "Publication services");
    const caseId = randomUUID();
    const caseData = { title: "Publication case", slug: "publication-case", summary: "Test case.",
      category_id: caseCategory, problem: "Problem", solution: "Solution", meta_title: "Meta", meta_description: "",
      keywords: ["case"], outcomes: ["First", "Second"], tech_stacks: ["A", "B"] };
    const image = { url: "https://example.test/staged.png" };
    await expect(await call("/api/admin/content/caseStudy", "POST", {
      id: caseId, image, values: { ...caseData, category_id: serviceCategory },
    }), 422);
    await expect(await call("/api/admin/content/caseStudy", "POST", { id: caseId, image, values: caseData }), 201);
    await expect(await call("/api/case-studies/publication-case"), 404);
    await publish("caseStudy", caseId);
    const caseResult = await (await expect(await call("/api/case-studies/publication-case"), 200)).json();
    assert.equal(caseResult.success, true);
    assert.equal(caseResult.data.category, "Publication studies");
    assert.deepEqual(caseResult.data.outcomes, ["First", "Second"]);
    assert.deepEqual(caseResult.data.tech_stack, ["A", "B"]);

    const serviceId = randomUUID();
    await expect(await call("/api/admin/content/service", "POST", { id: serviceId, image,
      values: { title: "Publication service", description: "Text.", category_id: serviceCategory, color: "#2563eb",
        sort_order: 7, keywords: ["service"] } }), 201);
    const services = async () => (await (await expect(await call("/api/services?search=Publication%20service"), 200)).json()).data;
    assert.equal((await services()).length, 0);
    await publish("service", serviceId);
    const [service] = await services();
    assert.equal(service.icon, image.url);
    assert.equal(service.is_active, true);
    assert.equal(service.sort_order, 7);
    assert.deepEqual(service.seo, { keywords: ["service"] });
    await publish("service", serviceId, "draft");
    assert.equal((await services()).length, 0);
    await expect(await call("/api/admin/content/service", "DELETE", { id: serviceId, updated_at: await version("service", serviceId) }), 200);

    // The HTTP mock returns local URLs. Use Blob-shaped values for the portable snapshot check.
    await db.update(mediaRedirects).set({ blobUrl: sql`'https://fixture.public.blob.vercel-storage.com/' || path` });
    const exportKey = randomBytes(32).toString("base64");
    const restoreKey = randomBytes(32).toString("base64");
    const oldKey = process.env.CMS_AI_KEY;
    process.env.CMS_AI_KEY = exportKey;
    try {
      await db.insert(aiConfigs).values({
        name: "fixture", baseUrl: "https://api.openai.com/v1", encryptedKey: encryptAiKey("fixture-export-secret"),
      });
    } finally {
      if (oldKey === undefined) delete process.env.CMS_AI_KEY;
      else process.env.CMS_AI_KEY = oldKey;
    }
    const runExport = async (kind: string) => {
      const result = await promisify(execFile)(process.execPath, ["--import", "tsx", "scripts/export.ts", kind], {
        env: { ...process.env, DATABASE_URL: url, CMS_AI_KEY: exportKey },
      });
      return JSON.parse(result.stdout);
    };
    const content = await runExport("content");
    const access = await runExport("access");
    const ai = await runExport("ai");
    assert.ok(content.media_redirects.length > 0);
    assert.ok(content.blog_posts.some((row: { id: string; status: string }) => row.id === draft.id && row.status === "published"));
    assert.ok(access.users.some((row: { id: number; password: string }) => row.id === 7 && /^\$2y\$/.test(row.password)));
    assert.equal(access.users[0].email_verified_at, "2026-01-02 03:04:05");
    assert.equal(ai[0].api_key, "fixture-export-secret");

    const pg = await PGlite.create({ extensions: { unaccent } });
    const socket = new PGLiteSocketServer({ db: pg, host: "127.0.0.1", port: 0, maxConnections: 4 });
    await socket.start();
    const restoreUrl = `postgresql://postgres:postgres@${socket.getServerConn()}/postgres?sslmode=disable`;
    const restore = connectDatabase(restoreUrl);
    try {
      await migrate(restore.db, { migrationsFolder: "./drizzle" });
      await replaceContent(restore.db, content);
      await replaceAccess(restore.db, access);
      const restoreAi = promisify(execFile)(process.execPath, ["--import", "tsx", "scripts/import-ai.ts"], {
        env: { ...process.env, DATABASE_URL: restoreUrl, CMS_AI_KEY: restoreKey, AI_PROVIDER_ORIGINS: "https://api.openai.com" },
      });
      restoreAi.child.stdin!.end(JSON.stringify(ai));
      await restoreAi;
      assert.deepEqual(await exportContent(restore.db), content);
      assert.deepEqual(await exportAccess(restore.db), access);
      const previous = process.env.CMS_AI_KEY;
      process.env.CMS_AI_KEY = restoreKey;
      try { assert.deepEqual(await exportAi(restore.db), ai); }
      finally {
        if (previous === undefined) delete process.env.CMS_AI_KEY;
        else process.env.CMS_AI_KEY = previous;
      }
    } finally {
      await restore.pool.end();
      await socket.stop();
      await pg.close();
    }
  } finally {
    await pool.end();
  }
}
