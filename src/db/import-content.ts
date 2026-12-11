import { getTableColumns, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import { isLegacyPath } from "../media/policy";
import { mediaRedirects } from "./media-ai-schema";
import {
  blogPosts, blogPostSeo, blogPostTags, caseStudies, caseStudyOutcomes,
  caseStudySeo, caseStudyTechStacks, categories, services, serviceSeo,
} from "./schema";

export const contentTables = {
  categories,
  blog_posts: blogPosts,
  blog_post_seo: blogPostSeo,
  blog_post_tags: blogPostTags,
  case_studies: caseStudies,
  case_study_seo: caseStudySeo,
  case_study_outcomes: caseStudyOutcomes,
  case_study_tech_stacks: caseStudyTechStacks,
  services,
  service_seo: serviceSeo,
};

const redirectsSchema = z.array(z.object({
  path: z.string().refine(isLegacyPath),
  blobUrl: z.url().refine((value) => {
    const url = URL.parse(value);
    return url?.protocol === "https:" && url.hostname.endsWith(".public.blob.vercel-storage.com") &&
      !url.username && !url.password && !url.search && !url.hash;
  }),
  checksum: z.string().regex(/^[a-f0-9]{64}$/).nullable().optional(),
}));

export async function replaceContent(db: NodePgDatabase, snapshot: unknown) {
  if (typeof snapshot !== "object" || snapshot === null || Array.isArray(snapshot)) {
    throw new Error("Expected a CMS content snapshot");
  }

  const tables: [string, PgTable][] = Object.entries(contentTables);
  const input = snapshot as Record<string, unknown>;
  const rowsByTable = tables.map(([name, table]) => [table, readRows(name, table, input[name])] as const);
  const redirects = Object.hasOwn(input, "media_redirects") ? redirectsSchema.parse(input.media_redirects) : [];

  await db.transaction(async (tx) => {
    await tx.execute(sql`truncate table ${sql.join(tables.map(([, table]) => sql`${table}`), sql`, `)} restart identity`);
    for (const [table, rows] of rowsByTable) {
      for (let offset = 0; offset < rows.length; offset += 500) {
        await tx.insert(table).values(rows.slice(offset, offset + 500));
      }
    }
    for (let offset = 0; offset < redirects.length; offset += 500) {
      await tx.insert(mediaRedirects).values(redirects.slice(offset, offset + 500)).onConflictDoUpdate({
        target: mediaRedirects.path,
        set: { blobUrl: sql`excluded."blobUrl"`, checksum: sql`excluded.checksum` },
      });
    }
    await tx.execute(sql`
      select setval(pg_get_serial_sequence('categories', 'id'),
        coalesce(max(id), 1), max(id) is not null) from ${categories}
    `);
  });
}

function readRows(name: string, table: PgTable, input: unknown) {
  if (!Array.isArray(input)) throw new Error(`Snapshot is missing ${name}`);
  const columns = getTableColumns(table);
  return input.map((value: unknown): Record<string, unknown> => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error(`Invalid row in ${name}`);
    }
    const row = value as Record<string, unknown>;
    for (const [key, column] of Object.entries(columns)) {
      if ((key === "id" || (column.notNull && !column.hasDefault)) && row[key] == null) {
        throw new Error(`Missing ${name}.${key}`);
      }
    }
    return Object.fromEntries(Object.entries(row).map(([key, value]) => {
      if (!Object.hasOwn(columns, key)) throw new Error(`Unknown field ${name}.${key}`);
      if (columns[key].dataType === "number" && value != null && !Number.isSafeInteger(value)) {
        throw new Error(`Invalid numeric value for ${name}.${key}`);
      }
      if (columns[key].dataType === "string" && value != null && typeof value !== "string") {
        throw new Error(`Invalid text value for ${name}.${key}`);
      }
      if (columns[key].dataType === "boolean" && value != null && typeof value !== "boolean") {
        throw new Error(`Invalid boolean value for ${name}.${key}`);
      }
      if (key === "keywords" && (!Array.isArray(value) || value.some((item) => typeof item !== "string"))) {
        throw new Error(`Invalid keywords in ${name}`);
      }
      // Laravel stores these UTC timestamps without an offset.
      if (columns[key].columnType === "PgTimestampString" && typeof value === "string" &&
          /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?$/.test(value)) {
        return [key, `${value.replace(" ", "T")}Z`];
      }
      return [key, value];
    }));
  });
}
