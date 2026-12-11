import { and, asc, count, desc, eq, exists, inArray, or } from "drizzle-orm";
import { database } from "../db/client";
import { blogPosts, blogPostSeo, blogPostTags } from "../db/schema";
import { apiDate, json, listParameters, listResponse, notFound, sameText, searchLike } from "./http";

async function withTags<T extends { id: string }>(posts: T[]) {
  if (!posts.length) return [];
  const rows = await database().select({ id: blogPostTags.blog_post_id, tag: blogPostTags.tag })
    .from(blogPostTags).where(inArray(blogPostTags.blog_post_id, posts.map(({ id }) => id)))
    .orderBy(asc(blogPostTags.sort_order));
  const tags = new Map<string, string[]>();
  for (const { id, tag } of rows) {
    if (!tags.has(id)) tags.set(id, []);
    tags.get(id)!.push(tag);
  }
  return posts.map((post) => ({ ...post, tags: tags.get(post.id) ?? [] }));
}

const listFields = {
  id: blogPosts.id,
  slug: blogPosts.slug,
  title: blogPosts.title,
  excerpt: blogPosts.excerpt,
  cover_image: blogPosts.cover_image,
  author_name: blogPosts.author_name,
  published_at: apiDate(blogPosts.published_at),
  status: blogPosts.status,
  featured: blogPosts.featured,
};

export async function list(request: Request) {
  const db = database();
  const params = listParameters(request);
  const { search } = params;
  const featured = params.get("featured");
  const tag = params.get("tag");
  const where = and(
    eq(blogPosts.status, "published"),
    search ? or(...[blogPosts.title, blogPosts.excerpt, blogPosts.content, blogPosts.author_name]
      .map((column) => searchLike(column, search))) : undefined,
    featured === null ? undefined : eq(blogPosts.featured, /^(1|true|on|yes)$/i.test(featured)),
    tag === null ? undefined : exists(db.select({ id: blogPostTags.id }).from(blogPostTags)
      .where(and(eq(blogPostTags.blog_post_id, blogPosts.id), searchLike(blogPostTags.tag, tag)))),
  );
  return listResponse(
    params, { featured, tag }, "Blog posts fetched successfully",
    db.select({ total: count() }).from(blogPosts).where(where),
    async (limit, offset) => withTags(await db.select(listFields).from(blogPosts).where(where)
      .orderBy(desc(blogPosts.published_at), desc(blogPosts.created_at)).limit(limit).offset(offset)),
  );
}

export async function detail(slug: string) {
  const [post] = await database().select({
    ...listFields,
    content: blogPosts.content,
    seo: {
      keywords: blogPostSeo.keywords,
      meta_title: blogPostSeo.meta_title,
      meta_description: blogPostSeo.meta_description,
    },
    created_at: apiDate(blogPosts.created_at),
    updated_at: apiDate(blogPosts.updated_at),
  }).from(blogPosts).leftJoin(blogPostSeo, eq(blogPostSeo.blog_post_id, blogPosts.id))
    .where(and(eq(blogPosts.status, "published"), sameText(blogPosts.slug, slug))).limit(1);

  if (!post) return notFound("BlogPost");
  const [result] = await withTags([post]);
  return json({ ...result, seo: post.seo ?? { meta_title: null, meta_description: null, keywords: [] } });
}
