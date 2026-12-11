import { and, asc, eq, or, sql } from "drizzle-orm";
import { apiDate } from "../api/http";
import { database } from "../db/client";
import {
  blogPosts, blogPostSeo, blogPostTags, caseStudies, caseStudyOutcomes, caseStudySeo, caseStudyTechStacks,
  categories, services, serviceSeo,
} from "../db/schema";
import type { ContentKind, EditorValues } from "./kinds";

const activeStatus = (column: typeof services.is_active | typeof categories.is_active) =>
  sql<string>`case when ${column} then 'published' else 'draft' end`;
const categoryId = sql<string>`cast(${categories.id} as char)`;

export const records = {
  blog: { table: blogPosts, id: blogPosts.id, title: blogPosts.title, status: blogPosts.status, updated: blogPosts.updated_at },
  caseStudy: { table: caseStudies, id: caseStudies.id, title: caseStudies.title, status: caseStudies.status, updated: caseStudies.updated_at },
  service: { table: services, id: services.id, title: services.title, status: activeStatus(services.is_active), updated: services.updated_at },
  category: { table: categories, id: categoryId, title: categories.name, status: activeStatus(categories.is_active), updated: categories.updated_at },
};

export async function listContent(kind: ContentKind, page: number) {
  const record = records[kind];
  const data = await database().select({
    id: record.id, title: record.title, status: record.status, updated_at: apiDate(record.updated),
  }).from(record.table)
    .orderBy(sql`${record.updated} desc`, asc(record.title), asc(record.id))
    .limit(21).offset((page - 1) * 20);
  return { rows: data.slice(0, 20), hasNext: data.length > 20 };
}

export function categoryOptions(type: "case-study" | "service", current?: number) {
  const matches = and(eq(categories.type, type), eq(categories.is_active, true));
  return database().select({ id: categories.id, name: categories.name }).from(categories)
    .where(current === undefined ? matches : or(matches, eq(categories.id, current)))
    .orderBy(asc(categories.sort_order), asc(categories.name), asc(categories.id));
}

function formValues(row: Record<string, unknown>): EditorValues {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [
    key, Array.isArray(value) ? value.join("\n") : String(value ?? ""),
  ]));
}

export async function readContent(kind: ContentKind, id: string) {
  const db = database();
  if (kind === "blog") {
    const [row] = await db.select({
      id: blogPosts.id, title: blogPosts.title, slug: blogPosts.slug, excerpt: blogPosts.excerpt, content: blogPosts.content,
      ai_workspace: blogPosts.ai_workspace, author_name: blogPosts.author_name, featured: blogPosts.featured,
      status: blogPosts.status, current_image: blogPosts.cover_image, published_at: apiDate(blogPosts.published_at),
      updated_at: apiDate(blogPosts.updated_at), meta_title: blogPostSeo.meta_title,
      meta_description: blogPostSeo.meta_description, keywords: blogPostSeo.keywords,
    }).from(blogPosts).leftJoin(blogPostSeo, eq(blogPostSeo.blog_post_id, blogPosts.id)).where(eq(blogPosts.id, id));
    if (!row) return null;
    const tags = await db.select({ tag: blogPostTags.tag }).from(blogPostTags)
      .where(eq(blogPostTags.blog_post_id, id)).orderBy(asc(blogPostTags.sort_order));
    return { values: formValues({ ...row, tags: tags.map(({ tag }) => tag) }), updated_at: row.updated_at };
  }
  if (kind === "caseStudy") {
    const [row] = await db.select({
      id: caseStudies.id, title: caseStudies.title, slug: caseStudies.slug, summary: caseStudies.summary,
      problem: caseStudies.problem, solution: caseStudies.solution, category_id: caseStudies.category_id,
      category: caseStudies.category, status: caseStudies.status, current_image: caseStudies.hero_image,
      published_at: apiDate(caseStudies.published_at), updated_at: apiDate(caseStudies.updated_at),
      meta_title: caseStudySeo.meta_title, meta_description: caseStudySeo.meta_description, keywords: caseStudySeo.keywords,
    }).from(caseStudies).leftJoin(caseStudySeo, eq(caseStudySeo.case_study_id, caseStudies.id)).where(eq(caseStudies.id, id));
    if (!row) return null;
    const [outcomes, techStack] = await Promise.all([caseStudyOutcomes, caseStudyTechStacks].map((table) =>
      db.select({ content: table.content }).from(table).where(eq(table.case_study_id, id)).orderBy(asc(table.sort_order)),
    ));
    return {
      values: formValues({ ...row, outcomes: outcomes.map(({ content }) => content), tech_stacks: techStack.map(({ content }) => content) }),
      updated_at: row.updated_at,
    };
  }
  if (kind === "service") {
    const [row] = await db.select({
      id: services.id, title: services.title, description: services.description, category_id: services.category_id,
      category: services.category, current_image: services.icon, color: services.color, sort_order: services.sort_order,
      updated_at: apiDate(services.updated_at), keywords: serviceSeo.keywords,
    }).from(services).leftJoin(serviceSeo, eq(serviceSeo.service_id, services.id)).where(eq(services.id, id));
    return row ? { values: formValues(row), updated_at: row.updated_at } : null;
  }
  const [row] = await db.select({
    id: categoryId, title: categories.name, slug: categories.slug, type: categories.type,
    sort_order: categories.sort_order, is_active: categories.is_active, updated_at: apiDate(categories.updated_at),
  }).from(categories).where(eq(categoryId, id));
  return row ? { values: formValues(row), updated_at: row.updated_at } : null;
}
