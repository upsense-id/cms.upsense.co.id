import { randomUUID } from "node:crypto";
import { and, eq, ne, sql, type SQL } from "drizzle-orm";
import type { AnyMySqlColumn } from "drizzle-orm/mysql-core";
import type { z } from "zod";
import { apiDate, sameText } from "../api/http";
import { sanitizeDraftHtml } from "../ai/html";
import { database } from "../db/client";
import { mediaRedirects } from "../db/media-ai-schema";
import {
  blogPosts, blogPostSeo, blogPostTags, caseStudies, caseStudyOutcomes, caseStudySeo, caseStudyTechStacks,
  categories, services, serviceSeo,
} from "../db/schema";
import type { ContentKind } from "./kinds";
import { records } from "./queries";
import { blogValues, caseStudyValues, categoryValues, serviceValues } from "./schema";
import type { status } from "./schema";
import { contentImage } from "./storage";

type Image = { pathname?: string; url?: string };
type SaveInput = { id: string; owner: string; updated_at?: string | null; image?: Image };
type Transaction = Parameters<Parameters<ReturnType<typeof database>["transaction"]>[0]>[0];

export class ContentError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function matchVersion(column: SQL | AnyMySqlColumn, version: string | null) {
  return sql`${column} <=> ${mysqlDate(version)}`;
}

function mysqlDate(value: string | null): string | null;
function mysqlDate(value: string | null | undefined): string | null | undefined;
function mysqlDate(value: string | null | undefined) {
  return typeof value === "string" ? value.replace("T", " ").replace(/Z$/, "") : value;
}

// Laravel timestamps have second precision. Advance the version on same-second edits.
function nextVersion(column: SQL | AnyMySqlColumn) {
  return sql`greatest(current_timestamp(), coalesce(${column} + interval 1 second, current_timestamp()))`;
}

function stale(): never {
  throw new ContentError("Konten sudah berubah. Muat ulang halaman sebelum menyimpan.", 409);
}

function missing(): never {
  throw new ContentError("Konten tidak ditemukan.", 404);
}

function invalidImage(): never {
  throw new ContentError("Unggah gambar atau isi URL gambar yang valid.", 422);
}

function cleanHtml(value: string, current?: string) {
  if (current !== undefined && current.trim().replace(/\r\n/g, "\n") === value.replace(/\r\n/g, "\n")) return current;
  const content = sanitizeDraftHtml(value);
  if (!content) throw new ContentError("Isi konten tidak valid.", 422);
  return content;
}

async function checkSlug(
  tx: Transaction,
  table: typeof blogPosts | typeof caseStudies | typeof categories,
  id: string,
  slug: string,
  current?: string,
) {
  if (current === slug) return;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new ContentError("Gunakan huruf kecil, angka, dan tanda hubung untuk slug baru.", 422);
  }
  const idText = sql<string>`cast(${table.id} as char)`;
  const [duplicate] = await tx.select({ id: idText }).from(table)
    .where(and(sameText(table.slug, slug), ne(idText, id))).limit(1);
  if (duplicate) throw new ContentError("Slug sudah digunakan.", 409);
}

export async function saveBlog(input: SaveInput, payload: z.infer<typeof blogValues>, publicationStatus?: z.infer<typeof status>) {
  const db = database();
  const editing = input.updated_at !== undefined;
  const [current] = editing
    ? await db.select().from(blogPosts).where(eq(blogPosts.id, input.id))
    : [];
  if (editing && !current) missing();
  const content = cleanHtml(payload.content, current?.content);
  const image = await contentImage("blog", input.id, input.owner, input.image ?? {}, current?.cover_image);
  if (!image) invalidImage();

  return db.transaction(async (tx) => {
    await checkSlug(tx, blogPosts, input.id, payload.slug, current?.slug);
    const values = {
      slug: payload.slug, title: payload.title, excerpt: payload.excerpt, content,
      ai_workspace: payload.ai_workspace || null, author_name: payload.author_name, cover_image: image.value,
      featured: payload.featured, published_at: mysqlDate(payload.published_at),
    };
    const result = {
      id: blogPosts.id, status: blogPosts.status, current_image: blogPosts.cover_image,
      updated_at: apiDate(blogPosts.updated_at), published_at: apiDate(blogPosts.published_at),
    };
    if (editing) {
      const publishedAt = publicationStatus === "published"
        ? sql`coalesce(${values.published_at === undefined ? blogPosts.published_at : sql`${values.published_at}`}, current_timestamp())`
        : values.published_at;
      const [updated] = await tx.update(blogPosts).set({
        ...values, published_at: publishedAt, status: publicationStatus, updated_at: nextVersion(blogPosts.updated_at),
      }).where(and(eq(blogPosts.id, input.id), matchVersion(blogPosts.updated_at, input.updated_at!)));
      if (!updated.affectedRows) stale();
    } else {
      try {
        await tx.insert(blogPosts).values({
          ...values, id: input.id, status: "draft", created_at: sql`current_timestamp()`, updated_at: sql`current_timestamp()`,
        });
      } catch (error) {
        if ((error as { cause?: { code?: string } }).cause?.code !== "ER_DUP_ENTRY") throw error;
        const [existing] = await tx.select({ ...result, slug: blogPosts.slug }).from(blogPosts)
          .where(eq(blogPosts.id, input.id)).for("update");
        if (!existing) throw error;
        if (existing.slug === payload.slug) return existing;
        return stale();
      }
    }
    if (image.blob) await tx.insert(mediaRedirects).values(image.blob).onDuplicateKeyUpdate({ set: { path: sql`${mediaRedirects.path}` } });
    const seo = { meta_title: payload.meta_title || null, meta_description: payload.meta_description || null,
      keywords: editing ? payload.keywords : [...new Set(payload.keywords)] };
    await tx.insert(blogPostSeo).values({ id: randomUUID(), blog_post_id: input.id, ...seo })
      .onDuplicateKeyUpdate({ set: seo });
    if (editing) await tx.delete(blogPostTags).where(eq(blogPostTags.blog_post_id, input.id));
    const tags = editing ? payload.tags : [...new Set(payload.tags)];
    if (tags.length) await tx.insert(blogPostTags).values(tags.map((tag, sort_order) => ({
      id: randomUUID(), blog_post_id: input.id, tag, sort_order,
    })));
    const [saved] = await tx.select(result).from(blogPosts).where(eq(blogPosts.id, input.id));
    return saved;
  });
}

async function categoryFor(
  tx: Transaction, type: "case-study" | "service", id: number | null,
  current?: { category_id: number | null; category: string },
) {
  if (id === null && current?.category_id === null) return { category_id: null, category: current.category };
  if (id !== null) {
    const [category] = await tx.select().from(categories).where(eq(categories.id, id)).for("update");
    if (category && ((category.type === type && category.is_active) || current?.category_id === id)) {
      return { category_id: category.id, category: category.name };
    }
  }
  throw new ContentError("Pilih kategori yang sesuai.", 422);
}

export async function saveCaseStudy(input: SaveInput, payload: z.infer<typeof caseStudyValues>) {
  const db = database();
  const editing = input.updated_at !== undefined;
  const [current] = editing ? await db.select().from(caseStudies).where(eq(caseStudies.id, input.id)) : [];
  if (editing && !current) missing();
  const image = await contentImage("caseStudy", input.id, input.owner, input.image ?? {}, current?.hero_image);
  if (!image) invalidImage();

  return db.transaction(async (tx) => {
    await checkSlug(tx, caseStudies, input.id, payload.slug, current?.slug);
    const values = {
      ...await categoryFor(tx, "case-study", payload.category_id, current),
      slug: payload.slug, title: payload.title, summary: payload.summary,
      problem: cleanHtml(payload.problem, current?.problem), solution: cleanHtml(payload.solution, current?.solution),
      hero_image: image.value,
      published_at: mysqlDate(payload.published_at), updated_at: sql`current_timestamp()`,
    };
    if (editing) {
      const [saved] = await tx.update(caseStudies).set({ ...values, updated_at: nextVersion(caseStudies.updated_at) })
        .where(and(eq(caseStudies.id, input.id), matchVersion(caseStudies.updated_at, input.updated_at!)));
      if (!saved.affectedRows) stale();
    } else {
      await tx.insert(caseStudies).values({ ...values, id: input.id, status: "draft", created_at: sql`current_timestamp()` });
    }
    if (image.blob) await tx.insert(mediaRedirects).values(image.blob).onDuplicateKeyUpdate({ set: { path: sql`${mediaRedirects.path}` } });
    const seo = { meta_title: payload.meta_title || null, meta_description: payload.meta_description || null, keywords: payload.keywords };
    await tx.insert(caseStudySeo).values({ id: randomUUID(), case_study_id: input.id, ...seo })
      .onDuplicateKeyUpdate({ set: seo });
    for (const [table, entries] of [[caseStudyOutcomes, payload.outcomes], [caseStudyTechStacks, payload.tech_stacks]] as const) {
      if (editing) await tx.delete(table).where(eq(table.case_study_id, input.id));
      if (entries.length) await tx.insert(table).values(entries.map((content, sort_order) => ({
        id: randomUUID(), case_study_id: input.id, content, sort_order,
      })));
    }
    return input.id;
  });
}

export async function saveService(input: SaveInput, payload: z.infer<typeof serviceValues>) {
  const db = database();
  const editing = input.updated_at !== undefined;
  const [current] = editing ? await db.select().from(services).where(eq(services.id, input.id)) : [];
  if (editing && !current) missing();
  const image = await contentImage("service", input.id, input.owner, input.image ?? {}, current?.icon);
  if (!image) invalidImage();

  return db.transaction(async (tx) => {
    const values = {
      ...await categoryFor(tx, "service", payload.category_id, current),
      title: payload.title, description: cleanHtml(payload.description, current?.description), icon: image.value,
      color: payload.color ?? current?.color ?? "#2563eb", sort_order: payload.sort_order,
      updated_at: sql`current_timestamp()`,
    };
    if (editing) {
      const [saved] = await tx.update(services).set({ ...values, updated_at: nextVersion(services.updated_at) })
        .where(and(eq(services.id, input.id), matchVersion(services.updated_at, input.updated_at!)));
      if (!saved.affectedRows) stale();
    } else {
      await tx.insert(services).values({ ...values, id: input.id, is_active: false, created_at: sql`current_timestamp()` });
    }
    if (image.blob) await tx.insert(mediaRedirects).values(image.blob).onDuplicateKeyUpdate({ set: { path: sql`${mediaRedirects.path}` } });
    await tx.insert(serviceSeo).values({ id: randomUUID(), service_id: input.id, keywords: payload.keywords })
      .onDuplicateKeyUpdate({ set: { keywords: payload.keywords } });
    return input.id;
  });
}

export async function saveCategory(input: SaveInput, payload: z.infer<typeof categoryValues>) {
  const db = database();
  const values = {
    name: payload.title, slug: payload.slug, type: payload.type, sort_order: payload.sort_order,
    is_active: payload.is_active, updated_at: sql`current_timestamp()`,
  };
  const expected = input.updated_at;
  return db.transaction(async (tx) => {
    if (expected === undefined) {
      await checkSlug(tx, categories, "", payload.slug);
      const [created] = await tx.insert(categories).values({ ...values, created_at: sql`current_timestamp()` })
        .$returningId();
      return String(created.id);
    }
    const [current] = await tx.select({ slug: categories.slug }).from(categories).where(eq(categories.id, Number(input.id)));
    if (!current) missing();
    await checkSlug(tx, categories, input.id, payload.slug, current.slug);
    const [saved] = await tx.update(categories).set({ ...values, updated_at: nextVersion(categories.updated_at) })
      .where(and(eq(categories.id, Number(input.id)), matchVersion(categories.updated_at, expected)));
    if (!saved.affectedRows) stale();
    return input.id;
  });
}

export async function setPublication(kind: ContentKind, id: string, version: string | null, status: string) {
  if (kind === "category" || (kind === "service" && status === "archived")) {
    throw new ContentError("Status publikasi tidak valid.", 422);
  }
  const record = records[kind];
  const assignments = kind === "service" ? sql`is_active = ${status === "published"}`
    : sql`status = ${status},
      published_at = case when ${status} = 'published' then coalesce(published_at, current_timestamp()) else published_at end`;
  const [changed] = await database().execute(sql`
    update ${record.table} set ${assignments}, updated_at = ${nextVersion(record.updated)}
    where ${record.id} = ${id} and ${matchVersion(record.updated, version)}
  `);
  if (!changed.affectedRows) stale();
}

export async function removeContent(kind: ContentKind, id: string, version: string | null) {
  const record = records[kind];
  const [changed] = await database().execute(sql`
    delete from ${record.table} where ${record.id} = ${id} and ${matchVersion(record.updated, version)}
  `);
  if (!changed.affectedRows) stale();
}
