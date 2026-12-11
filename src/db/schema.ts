import {
  bigint, boolean, index, int, json, longtext, mysqlTable, text, timestamp, varchar,
} from "drizzle-orm/mysql-core";

const id = () => varchar({ length: 191 }).primaryKey();
const date = () => timestamp({ mode: "string" });
const timestamps = () => ({ created_at: date(), updated_at: date() });
const keywords = () => json().$type<string[]>().notNull().default([]);

export const categories = mysqlTable("categories", {
  id: bigint({ mode: "number", unsigned: true }).autoincrement().primaryKey(),
  name: varchar({ length: 255 }).notNull(),
  slug: varchar({ length: 255 }).notNull().unique(),
  type: varchar({ length: 50 }).notNull(),
  sort_order: int().notNull().default(0),
  is_active: boolean().notNull().default(true),
  ...timestamps(),
});

export const blogPosts = mysqlTable("blog_posts", {
  id: id(),
  slug: varchar({ length: 191 }).notNull().unique(),
  title: text().notNull(),
  excerpt: text().notNull(),
  content: longtext().notNull(),
  ai_workspace: longtext(),
  cover_image: text().notNull(),
  author_name: varchar({ length: 255 }).notNull(),
  published_at: date(),
  status: varchar({ length: 50 }).notNull().default("draft"),
  featured: boolean().notNull().default(false),
  ...timestamps(),
}, (table) => [index("idx_blog_posts_status_published_at").on(table.status, table.published_at)]);

export const blogPostSeo = mysqlTable("blog_post_seo", {
  id: id(),
  blog_post_id: varchar({ length: 191 }).notNull().unique().references(() => blogPosts.id, { onDelete: "cascade" }),
  meta_title: text(),
  meta_description: text(),
  keywords: keywords(),
});

export const blogPostTags = mysqlTable("blog_post_tags", {
  id: id(),
  blog_post_id: varchar({ length: 191 }).notNull().references(() => blogPosts.id, { onDelete: "cascade" }),
  tag: varchar({ length: 255 }).notNull(),
  sort_order: int().notNull().default(0),
}, (table) => [index("idx_blog_post_tags_blog_post_id").on(table.blog_post_id)]);

export const caseStudies = mysqlTable("case_studies", {
  id: id(),
  slug: varchar({ length: 191 }).notNull().unique(),
  title: text().notNull(),
  category: varchar({ length: 255 }).notNull(),
  category_id: bigint({ mode: "number", unsigned: true }).references(() => categories.id, { onDelete: "set null" }),
  summary: text().notNull(),
  hero_image: text().notNull(),
  published_at: date(),
  status: varchar({ length: 50 }).notNull().default("draft"),
  problem: longtext().notNull(),
  solution: longtext().notNull(),
  ...timestamps(),
}, (table) => [index("idx_case_studies_status_published_at").on(table.status, table.published_at)]);

export const caseStudySeo = mysqlTable("case_study_seo", {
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
  sort_order: int().notNull().default(0),
});

export const caseStudyOutcomes = mysqlTable("case_study_outcomes", caseStudyEntries(),
  (table) => [index("idx_case_study_outcomes_case_study_id").on(table.case_study_id)]);
export const caseStudyTechStacks = mysqlTable("case_study_tech_stacks", caseStudyEntries(),
  (table) => [index("idx_case_study_tech_stacks_case_study_id").on(table.case_study_id)]);

export const services = mysqlTable("services", {
  id: id(),
  category: varchar({ length: 255 }).notNull(),
  category_id: bigint({ mode: "number", unsigned: true }).references(() => categories.id, { onDelete: "set null" }),
  title: text().notNull(),
  description: text().notNull(),
  icon: varchar({ length: 255 }).notNull(),
  color: varchar({ length: 100 }).notNull(),
  sort_order: int().notNull().default(0),
  is_active: boolean().notNull().default(true),
  ...timestamps(),
}, (table) => [index("idx_services_active_sort").on(table.is_active, table.sort_order)]);

export const serviceSeo = mysqlTable("service_seo", {
  id: id(),
  service_id: varchar({ length: 191 }).notNull().unique().references(() => services.id, { onDelete: "cascade" }),
  keywords: keywords(),
});
