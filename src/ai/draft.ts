import { z } from "zod";

export const draftSchema = z.object({
  title: z.string().trim().min(1).max(500),
  slug: z.string().trim().min(1).max(191).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  excerpt: z.string().trim().min(1).max(5000),
  content: z.string().trim().min(1).max(250000),
  meta_title: z.string().trim().max(500),
  meta_description: z.string().trim().max(5000),
  keywords: z.array(z.string().trim().min(1).max(255)).max(100),
  tags: z.array(z.string().trim().min(1).max(255)).max(100),
});

export type Draft = z.infer<typeof draftSchema>;

export function blogSlug(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 191).replace(/-$/, "");
}
