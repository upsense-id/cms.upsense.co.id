import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createConnection } from "mysql2/promise";

export async function createTestDatabase() {
  const source = process.env.CMS_TEST_DATABASE_URL;
  if (!source) throw new Error("Set CMS_TEST_DATABASE_URL to the dedicated MySQL test server.");
  const database = "cms_test_" + randomUUID().replaceAll("-", "");
  const url = new URL(source);
  url.pathname = "/";
  const server = await createConnection({ uri: url.href, multipleStatements: true });
  const cleanup = async () => {
    try { await server.query("drop database if exists " + database); }
    finally { await server.end(); }
  };
  try {
    await server.query("create database " + database + " character set utf8mb4 collate utf8mb4_unicode_ci");
    await server.query("use " + database);
    const laravel = await readFile(new URL("./fixtures/laravel-mysql.sql", import.meta.url), "utf8");
    const cms = await readFile(new URL("../mysql/0001_cms.sql", import.meta.url), "utf8");
    await server.query(laravel);
    await server.query(cms);
    url.pathname = "/" + database;
    return { url: url.href, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

const date = "2026-01-02 03:04:05";

function post(id: string, slug: string, image: string, status = "published") {
  return { id, slug, status, title: slug, content: "<p>Body</p>", excerpt: "Summary",
    cover_image: "/storage/" + image, author_name: "Editor", featured: id === "blog-2",
    created_at: date, updated_at: date, published_at: id === "blog-2" ? "2026-01-03 03:04:05" : date };
}

function study(id: string, slug: string, hero_image: string, status = "published") {
  return { id, slug, status, title: slug, hero_image, category: "Web", summary: "Summary",
    problem: "Problem", solution: "Solution", created_at: date, updated_at: date, published_at: date };
}

function service(id: string, title: string, icon: string, is_active = true) {
  return { id, title, icon, is_active, category: "Web", description: "Contract service", color: "#2563eb", sort_order: 0,
    created_at: date, updated_at: date };
}

export const source = {
  users: [{ id: 7, name: "Contract Editor", email: "editor@example.test" }],
  roles: [{ id: 1, name: "Editor", slug: "editor" }],
  permissions: [{ id: 1, name: "Manage blog", slug: "blog.manage" }],
  role_user: [{ user_id: 7, role_id: 1 }],
  permission_role: [{ role_id: 1, permission_id: 1 }],
  categories: [{ id: 41, name: "Web", slug: "web", type: "service" }],
  blog_posts: [
    post("blog-1", "older-post", "older.png"),
    post("blog-2", "latest-post", "latest.png"),
    post("blog-3", "draft-post", "draft.png", "draft"),
  ],
  blog_post_tags: [{ id: "tag-1", blog_post_id: "blog-2", tag: "cafe", sort_order: 0 }],
  blog_post_seo: [{ id: "seo-1", blog_post_id: "blog-2", keywords: ["test"] }],
  case_studies: [
    study("case-1", "older-case", "cases/older.png"),
    study("case-2", "latest-case", "cases/latest.png"),
    study("case-3", "draft-case", "cases/draft.png", "draft"),
  ],
  case_study_outcomes: [{ id: "outcome-1", case_study_id: "case-2", content: "First", sort_order: 0 }],
  case_study_seo: [],
  case_study_tech_stacks: [{ id: "stack-1", case_study_id: "case-2", content: "MySQL", sort_order: 0 }],
  services: [
    service("service-1", "Zeta", "services/zeta.png"),
    { ...service("service-2", "Alpha", "services/alpha.png"), category_id: 41 },
    service("service-3", "Inactive", "services/inactive.png", false),
  ],
  service_seo: [],
};
