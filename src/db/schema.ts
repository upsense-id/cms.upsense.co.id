import {
  bigint, bigserial, boolean, index, integer, jsonb, pgTable, text, timestamp, varchar,
} from "drizzle-orm/pg-core";

const id = () => varchar({ length: 191 }).primaryKey();
const date = () => timestamp({ precision: 6, mode: "string", withTimezone: true });
const timestamps = () => ({ created_at: date(), updated_at: date() });
const keywords = () => jsonb().$type<string[]>().notNull().default([]);

export const categories = pgTable("categories", {
  id: bigserial({ mode: "number" }).primaryKey(),
  name: varchar({ length: 255 }).notNull(),
  slug: varchar({ length: 255 }).notNull().unique(),
  type: varchar({ length: 50 }).notNull(),
  sort_order: integer().notNull().default(0),
  is_active: boolean().notNull().default(true),
  ...timestamps(),
});

export const blogPosts = pgTable("blog_posts", {
  id: id(),
  slug: varchar({ length: 191 }).notNull().unique(),
  title: text().notNull(),
  excerpt: text().notNull(),
  content: text().notNull(),
  ai_workspace: text(),
  cover_image: text().notNull(),
  author_name: varchar({ length: 255 }).notNull(),
  published_at: date(),
  status: varchar({ length: 50 }).notNull().default("draft"),
  featured: boolean().notNull().default(false),
  ...timestamps(),
}, (table) => [index().on(table.status, table.published_at)]);

export const blogPostSeo = pgTable("blog_post_seo", {
  id: id(),
  blog_post_id: varchar({ length: 191 }).notNull().unique().references(() => blogPosts.id, { onDelete: "cascade" }),
  meta_title: text(),
  meta_description: text(),
  keywords: keywords(),
});

export const blogPostTags = pgTable("blog_post_tags", {
  id: id(),
  blog_post_id: varchar({ length: 191 }).notNull().references(() => blogPosts.id, { onDelete: "cascade" }),
  tag: varchar({ length: 255 }).notNull(),
  sort_order: integer().notNull().default(0),
}, (table) => [index().on(table.blog_post_id)]);

export const caseStudies = pgTable("case_studies", {
  id: id(),
  slug: varchar({ length: 191 }).notNull().unique(),
  title: text().notNull(),
  category: varchar({ length: 255 }).notNull(),
  category_id: bigint({ mode: "number" }).references(() => categories.id, { onDelete: "set null" }),
  summary: text().notNull(),
  hero_image: text().notNull(),
  published_at: date(),
  status: varchar({ length: 50 }).notNull().default("draft"),
  problem: text().notNull(),
  solution: text().notNull(),
  ...timestamps(),
}, (table) => [index().on(table.status, table.published_at)]);

export const caseStudySeo = pgTable("case_study_seo", {
  id: id(),
  case_study_id: varchar({ length: 191 }).notNull().unique().references(() => caseStudies.id, { onDelete: "cascade" }),
  meta_title: text(),
  meta_description: text(),
  keywords: keywords(),
});

const caseStudyEntries = () => ({
  id: id(),
  case_study_id: varchar({ length: 191 }).notNull().references(() => caseStudies.id, { onDelete: "cascade" }),
  content: text().notNull(),
  sort_order: integer().notNull().default(0),
});

export const caseStudyOutcomes = pgTable("case_study_outcomes", caseStudyEntries(),
  (table) => [index().on(table.case_study_id)]);
export const caseStudyTechStacks = pgTable("case_study_tech_stacks", caseStudyEntries(),
  (table) => [index().on(table.case_study_id)]);

export const services = pgTable("services", {
  id: id(),
  category: varchar({ length: 255 }).notNull(),
  category_id: bigint({ mode: "number" }).references(() => categories.id, { onDelete: "set null" }),
  title: text().notNull(),
  description: text().notNull(),
  icon: varchar({ length: 255 }).notNull(),
  color: varchar({ length: 100 }).notNull(),
  sort_order: integer().notNull().default(0),
  is_active: boolean().notNull().default(true),
  ...timestamps(),
}, (table) => [index().on(table.is_active, table.sort_order)]);

export const serviceSeo = pgTable("service_seo", {
  id: id(),
  service_id: varchar({ length: 191 }).notNull().unique().references(() => services.id, { onDelete: "cascade" }),
  keywords: keywords(),
});
