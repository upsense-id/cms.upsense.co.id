import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { writeFile, mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { getPayloadFromClientToken, upload } from "@vercel/blob/client";
import { eq } from "drizzle-orm";
import { consumeEvents } from "../src/ai/events";
import { permissions, permissionRoles } from "../src/db/access-schema";
import { connectDatabase } from "../src/db/client";
import { aiConfigs } from "../src/db/media-ai-schema";
import { blogPosts } from "../src/db/schema";
import { migrateMedia, missingMedia } from "../src/media/migrate";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aTTIAAAAASUVORK5CYII=", "base64");
const fakeKey = "test-provider-key";
const modelOutput = {
  title: "Judul Café", slug: "Artikel Café", excerpt: "Ringkasan.", content: "<p>Isi</p><script>alert(1)</script>",
  meta_title: "Meta", meta_description: "Deskripsi", keywords: [" keyword ", "keyword", ""], tags: ["tag", "tag"],
};

export async function verifyMediaAndAi(cms: string, databaseUrl: string, cookie: string, directory: string) {
  const transport = new Map<string, { bytes: Buffer; contentType: string }>();
  const blobApi = createServer(async (request, response) => {
    const address = "http://127.0.0.1:" + (blobApi.address() as AddressInfo).port;
    const url = new URL(request.url!, address);
    const asset = url.pathname.startsWith("/file/");
    const key = asset ? decodeURIComponent(url.pathname.slice(6))
      : url.searchParams.get("pathname") ?? url.searchParams.get("url") ?? "";
    if (request.method === "PUT") {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      transport.set(key, { bytes, contentType: String(request.headers["x-content-type"]) });
    }
    const blob = transport.get(key);
    if (!blob) {
      response.writeHead(404, { "Content-Type": "application/json" }).end('{"error":{"code":"not_found","message":"Not found"}}');
      return;
    }
    if (asset) {
      response.writeHead(200, { "Content-Type": blob.contentType }).end(blob.bytes);
      return;
    }
    const link = address + "/file/" + encodeURIComponent(key);
    response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
      pathname: key, url: link, downloadUrl: link, size: blob.bytes.length, contentType: blob.contentType,
      contentDisposition: "inline", cacheControl: "public, max-age=300", uploadedAt: new Date().toISOString(), etag: "test",
    }));
  });
  blobApi.listen(0, "127.0.0.1");
  await once(blobApi, "listening");

  const env = {
    BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_teststore_unit-test-secret",
    VERCEL_BLOB_API_URL: "http://127.0.0.1:" + (blobApi.address() as AddressInfo).port,
    AI_PROVIDER_ORIGINS: "https://provider.example.test,https://another.example.test",
    LARAVEL_APP_KEY: "base64:" + Buffer.alloc(32, 7).toString("base64"),
  };
  const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);

  const originalFetch = globalThis.fetch;
  let providerMode: "stream" | "json" | "fail" = "stream";
  let providerCalls = 0;
  let connectionCalls = 0;
  globalThis.fetch = async (request, options) => {
    const url = request instanceof Request ? request.url : String(request);
    if (url !== "https://provider.example.test/v1/chat/completions") return originalFetch(request, options);
    assert.equal(new Headers(options?.headers).get("authorization"), "Bearer " + fakeKey);
    assert.equal(options?.redirect, "error");
    const input = JSON.parse(String(options?.body));
    assert.equal(input.model, "test-model");
    if (input.stream === false) {
      connectionCalls++;
      assert.equal(input.max_tokens, 1);
      return Response.json({ choices: [{ message: { content: "OK" } }] });
    }
    providerCalls++;
    assert.equal(input.stream, true);
    assert.match(input.messages[1].content, /"research_required":true/);
    if (providerMode === "fail") return Response.json({ error: "private provider response" }, { status: 502 });
    const draft = JSON.stringify(modelOutput);
    if (providerMode === "json") return Response.json({ choices: [{ message: { content: "```json\n" + draft + "\n```" } }] });
    const sse = [draft.slice(0, 25), draft.slice(25)].map((part) =>
      "data: " + JSON.stringify({ choices: [{ delta: { content: part } }] }) + "\r\n\r\n").join("") + "data: [DONE]";
    const bytes = new TextEncoder().encode(sse);
    return new Response(new ReadableStream({
      start(controller) {
        for (let offset = 0; offset < bytes.length; offset += 9) controller.enqueue(bytes.slice(offset, offset + 9));
        controller.close();
      },
    }), { headers: { "Content-Type": "text/event-stream" } });
  };

  const { db, pool } = connectDatabase(databaseUrl);
  const call = (path: string, method: string, body?: object, headers?: Record<string, string>) => fetch(cms + path, {
    method,
    headers: { Cookie: cookie, Origin: cms, ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  async function expectStatus(response: Response, status: number) {
    assert.equal(response.status, status, response.url + (response.status === status ? "" : " " + (await response.text()).slice(0, 450)));
    return response;
  }
  const tokenRequest = (pathname: string) => ({
    type: "blob.generate-client-token", payload: { pathname, clientPayload: null, multipart: false },
  });
  const direct = (pathname: string, bytes: Blob) => upload(pathname, bytes, {
    access: "public", handleUploadUrl: cms + "/api/admin/media",
    headers: { Cookie: cookie, Origin: cms }, contentType: "image/png",
  });

  try {
    const source = join(directory, "storage");
    for (const folder of ["", "cases", "services"]) await mkdir(join(source, folder), { recursive: true });
    const oldPaths = ["older.png", "latest.png", "cases/older.png", "cases/latest.png", "services/alpha.png", "services/zeta.png"];
    for (const path of oldPaths) await writeFile(join(source, path), png);
    assert.deepEqual(await migrateMedia(db, source), { uploaded: 6, skipped: 0 });
    assert.deepEqual(await migrateMedia(db, source), { uploaded: 0, skipped: 6 });
    const missing = ["cases/draft.png", "draft.png", "services/inactive.png"];
    assert.deepEqual(await missingMedia(db), missing);
    for (const path of missing) await writeFile(join(source, path), png);
    assert.deepEqual(await migrateMedia(db, source), { uploaded: 3, skipped: 6 });
    assert.deepEqual(await missingMedia(db), []);
    const old = await expectStatus(await fetch(cms + "/storage/latest.png"), 200);
    assert.deepEqual(new Uint8Array(await old.arrayBuffer()), new Uint8Array(png));
    await expectStatus(await fetch(cms + "/storage/missing.png"), 404);

    await expectStatus(await call("/api/admin/ai", "GET"), 403);
    const cover = "cms/blog/7/blog-2/" + randomUUID() + ".png";
    await expectStatus(await call("/api/admin/media", "POST", tokenRequest(cover), { Cookie: "" }), 401);
    await expectStatus(await call("/api/admin/media", "POST", tokenRequest(cover.replace("/7/", "/8/"))), 403);
    await expectStatus(await call("/api/admin/media", "POST", tokenRequest(cover.replace(".png", ".html"))), 422);
    const service = "cms/service/7/service-2/" + randomUUID() + ".png";
    await expectStatus(await call("/api/admin/media", "POST", tokenRequest(service)), 403);
    const issued = await (await expectStatus(await call("/api/admin/media", "POST", tokenRequest(cover)), 200)).json();
    const policy = getPayloadFromClientToken(issued.clientToken);
    assert.deepEqual(policy.allowedContentTypes, ["image/png"]);
    assert.equal(policy.maximumSizeInBytes, 5 * 1024 * 1024);
    assert.equal(policy.pathname, cover);
    await expectStatus(await call("/api/admin/media", "PATCH", { pathname: cover, previous: "/storage/latest.png" }), 422);
    const fullSize = Buffer.alloc(policy.maximumSizeInBytes!);
    png.copy(fullSize);
    const uploadResult = await direct(cover, new Blob([fullSize], { type: "image/png" }));
    assert.equal(uploadResult.pathname, cover);
    assert.equal(transport.get(cover)?.bytes.length, fullSize.length);
    const attachment = await (await expectStatus(await call("/api/admin/media", "PATCH",
      { pathname: cover, previous: "/storage/latest.png" }), 200)).json();
    assert.equal(attachment.path, "/storage/" + cover);
    await expectStatus(await call("/api/admin/media", "PATCH", { pathname: cover, previous: "/storage/latest.png" }), 200);
    assert.equal((await (await fetch(cms + "/api/blog-posts/latest-post")).json()).cover_image, attachment.path);
    await expectStatus(await fetch(cms + "/storage/latest.png"), 200);

    const grants = await db.insert(permissions).values([
      { name: "Manage users", slug: "user.manage" },
      { name: "Manage services", slug: "service.manage" },
      { name: "Manage case studies", slug: "case-study.manage" },
    ]).$returningId();
    await db.insert(permissionRoles).values(grants.map((grant) => ({ permissionId: grant.id, roleId: 1 })));

    for (const [kind, id, previous, publicPath, field] of [
      ["service", "service-2", "services/alpha.png", "/api/services", "icon"],
      ["caseStudy", "case-2", "cases/latest.png", "/api/case-studies/latest-case", "hero_image"],
    ]) {
      const path = ["cms", kind, "7", id, randomUUID() + ".png"].join("/");
      const token = await (await expectStatus(await call("/api/admin/media", "POST", tokenRequest(path)), 200)).json();
      assert.equal(getPayloadFromClientToken(token.clientToken).maximumSizeInBytes, 2 * 1024 * 1024);
      await direct(path, new Blob([png], { type: "image/png" }));
      await expectStatus(await call("/api/admin/media", "PATCH", { pathname: path, previous }), 200);
      const response = await (await fetch(cms + publicPath)).json();
      assert.equal((Array.isArray(response.data) ? response.data[0] : response.data)[field], path);
    }
    assert.deepEqual(await missingMedia(db), []);

    await expectStatus(await call("/api/admin/ai", "PUT", { name: "blocked", baseUrl: "http://127.0.0.1", apiKey: fakeKey }), 422);
    await expectStatus(await call("/api/admin/ai", "PUT", { name: "blocked", baseUrl: "https://provider.example.test/v1", apiKey: fakeKey },
      { Origin: "https://untrusted.example.test" }), 403);
    const saved = await (await expectStatus(await call("/api/admin/ai", "PUT", {
      name: "test-model", baseUrl: "https://provider.example.test/v1/", apiKey: fakeKey,
    }), 200)).json();
    assert.deepEqual(Object.keys(saved.data).sort(), ["baseUrl", "id", "name"]);
    const id = saved.data.id;
    const [config] = await db.select().from(aiConfigs).where(eq(aiConfigs.id, id));
    assert.notEqual(config.encryptedKey, fakeKey);
    await expectStatus(await call("/api/admin/ai", "PUT", {
      name: "test-model", baseUrl: config.baseUrl, apiKey: "unexpected-replacement", createOnly: true,
    }), 409);
    await expectStatus(await call("/api/admin/ai", "POST", { id, name: "test-model", baseUrl: config.baseUrl }, { Cookie: "" }), 401);
    await expectStatus(await call("/api/admin/ai", "POST", {
      id, name: "test-model", baseUrl: "https://another.example.test/v1",
    }), 422);
    await expectStatus(await call("/api/admin/ai", "POST", {
      name: "test-model", baseUrl: "http://127.0.0.1", apiKey: fakeKey,
    }), 422);
    const check = await expectStatus(await call("/api/admin/ai", "POST", { id, name: "test-model", baseUrl: config.baseUrl }), 200);
    assert.deepEqual(await check.json(), { message: "Model merespons. Koneksi berhasil." });
    assert.equal(connectionCalls, 1);
    await expectStatus(await call("/api/admin/ai", "PUT", {
      id, name: "test-model", baseUrl: "https://another.example.test/v1",
    }), 422);
    await expectStatus(await call("/api/admin/ai", "PUT", { id, name: "test-model", baseUrl: config.baseUrl }), 200);
    assert.match(await (await expectStatus(await call("/internal/system-config", "GET"), 200)).text(), /Pengaturan AI/);
    const editorPage = await (await expectStatus(await call("/internal/blog-posts/create", "GET"), 200)).text();
    assert.ok(editorPage.includes("Tambah artikel") && editorPage.includes("AI Workspace"));
    assert.match(await (await expectStatus(await call("/internal/media", "GET"), 200)).text(), /Gambar konten/);

    async function generate() {
      const response = await expectStatus(await call("/api/admin/blog/generate", "POST", {
        ai_config: String(id), ai_workspace: "keyword artikel",
      }), 200);
      assert.match(response.headers.get("content-type") ?? "", /text\/event-stream/);
      const events: { type: string; data?: typeof modelOutput; message?: string }[] = [];
      await consumeEvents(response.body!, (data) => events.push(JSON.parse(data)));
      return events;
    }

    const stream = await generate();
    const draft = stream.at(-1)?.data;
    assert.ok(stream.some((event) => event.type === "chunk"));
    assert.equal(stream.at(-1)?.type, "done");
    assert.equal(draft?.slug, "artikel-cafe");
    assert.equal(draft?.content, "<p>Isi</p>");
    assert.deepEqual(draft?.keywords, ["keyword"]);
    providerMode = "json";
    assert.deepEqual((await generate()).at(-1)?.data, draft);
    providerMode = "fail";
    const error = (await generate()).at(-1);
    assert.equal(error?.type, "error");
    assert.doesNotMatch(error?.message ?? "", /private provider response/);
    assert.equal(providerCalls, 3);

    const newId = randomUUID();
    const draftCover = "cms/blog/7/" + newId + "/" + randomUUID() + ".png";
    await direct(draftCover, new Blob([png], { type: "image/png" }));
    const submission = { ...draft, id: newId, author_name: "Editor", cover_pathname: draftCover, ai_workspace: "Brief tersimpan" };
    await expectStatus(await call("/api/admin/blog/drafts", "POST", submission), 201);
    await expectStatus(await call("/api/admin/blog/drafts", "POST", submission), 201);
    const [post] = await db.select().from(blogPosts).where(eq(blogPosts.id, newId));
    assert.equal(post.status, "draft");
    assert.equal(post.featured, false);
    assert.equal(post.ai_workspace, "Brief tersimpan");
    await expectStatus(await fetch(cms + "/api/blog-posts/artikel-cafe"), 404);
    await expectStatus(await fetch(cms + "/storage/" + draftCover), 200);
    const datedId = randomUUID();
    const planned = { ...submission, id: datedId, slug: "draf-terjadwal",
      cover_pathname: undefined, cover_url: "https://example.test/cover.jpg",
      published_at: "2026-11-01T08:00:00.000Z", featured: true };
    await expectStatus(await call("/api/admin/blog/drafts", "POST", planned), 201);
    const [dated] = await db.select().from(blogPosts).where(eq(blogPosts.id, datedId));
    assert.equal(dated.status, "draft");
    assert.equal(dated.featured, true);
    assert.equal(new Date(dated.published_at!.replace(" ", "T") + "Z").toISOString(), planned.published_at);
    await expectStatus(await fetch(cms + "/api/blog-posts/draf-terjadwal"), 404);
    await expectStatus(await call("/api/admin/ai", "DELETE", { id }), 200);
  } finally {
    await pool.end();
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await new Promise<void>((resolve, reject) => blobApi.close((error) => error ? reject(error) : resolve()));
  }
}
