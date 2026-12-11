import { z } from "zod";
import { draftSchema } from "../ai/draft";

export const contentId = z.string().regex(/^[a-zA-Z0-9_-]{1,191}$/);
export const version = z.iso.datetime().nullable();
export const status = z.enum(["draft", "published", "archived"]);
const text = (max: number) => z.string().trim().min(1).max(max);
const slug = (max: number) => text(max).refine((value) => !/[\/\\]/.test(value) && value !== "." && value !== "..");
const order = z.number().int().min(0).max(2_147_483_647);
const keywords = draftSchema.shape.keywords;
const description = draftSchema.shape.meta_description;
export const image = z.object({ pathname: z.string().max(1024).optional(), url: z.string().trim().max(2048).optional() });

export const blogValues = draftSchema.extend({
  slug: slug(191),
  ai_workspace: z.string().max(50_000).optional(),
  author_name: text(255),
  featured: z.boolean(),
  published_at: version.optional(),
});
export const caseStudyValues = z.object({
  title: text(500), slug: slug(191), summary: text(5000),
  category_id: z.number().int().positive().nullable(),
  problem: text(250000), solution: text(250000),
  meta_title: draftSchema.shape.meta_title, meta_description: description, keywords,
  outcomes: z.array(text(2000)).max(100),
  tech_stacks: z.array(text(2000)).max(100),
  published_at: version.optional(),
});
export const serviceValues = z.object({
  title: text(500), description: text(250000), category_id: z.number().int().positive().nullable(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(), sort_order: order, keywords,
});
export const categoryValues = z.object({
  title: text(255), slug: slug(255),
  type: z.enum(["case-study", "service"]), sort_order: order, is_active: z.boolean(),
});

export const saveEnvelope = z.object({
  id: contentId.optional(),
  updated_at: version.optional(),
  image: image.optional(),
  values: z.unknown(),
});
export const changeVisibility = z.object({ id: contentId, updated_at: version, status });
export const removeRecord = z.object({ id: contentId, updated_at: version });
