import { head, BlobNotFoundError } from "@vercel/blob";
import { eq, sql } from "drizzle-orm";
import { database, queryRows } from "../db/client";
import { mediaRedirects } from "../db/media-ai-schema";
import { blogPosts, caseStudies, services } from "../db/schema";
import { isLegacyPath, parseUploadPath, type MediaKind } from "./policy";

const targets = {
  blog: { table: blogPosts, field: sql.identifier("cover_image") },
  caseStudy: { table: caseStudies, field: sql.identifier("hero_image") },
  service: { table: services, field: sql.identifier("icon") },
};

export async function mediaRecords(kinds: MediaKind[]) {
  const queries = kinds.map((kind) => {
    const { table, field } = targets[kind];
    return sql`select ${kind} as kind, id, title, ${field} as path from ${table}`;
  });
  const rows = await queryRows<{ kind: MediaKind; id: string; title: string; path: string }>(database(),
    sql`${sql.join(queries, sql` union all `)} order by title, id`,
  );
  return kinds.map((kind) => ({ kind, records: rows.filter((row) => row.kind === kind) }));
}

export async function mediaRecordExists(kind: MediaKind, id: string) {
  const rows = await queryRows(database(),
    sql`select id from ${targets[kind].table} where id = ${id}`,
  );
  return rows.length > 0;
}

export async function verifiedUpload(path: string) {
  const parsed = parseUploadPath(path);
  if (!parsed) return null;
  try {
    const blob = await head(path);
    if (blob.pathname !== path || blob.contentType !== parsed.contentType || blob.size < 1 ||
        blob.size > parsed.policy.maximumSizeInBytes) return null;
    return { path, blobUrl: blob.url };
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  }
}

export function storedImagePath(kind: MediaKind, path: string) {
  return kind === "blog" ? "/storage/" + path : path;
}

export async function attachImage(kind: MediaKind, id: string, previous: string, upload: { path: string; blobUrl: string }) {
  const { table, field } = targets[kind];
  const value = storedImagePath(kind, upload.path);
  return database().transaction(async (tx) => {
    const [result] = await tx.execute(sql`
      update ${table} set ${field} = ${value}, updated_at = greatest(current_timestamp(), coalesce(updated_at + interval 1 second, current_timestamp()))
      where id = ${id} and binary ${field} = ${previous}
    `);
    if (!result.affectedRows) {
      const current = await queryRows<{ path: string }>(tx,
        sql`select ${field} as path from ${table} where id = ${id}`,
      );
      return current[0]?.path === value ? value : null;
    }
    await tx.insert(mediaRedirects).values(upload).onDuplicateKeyUpdate({ set: { path: sql`${mediaRedirects.path}` } });
    return value;
  });
}

export async function legacyMediaResponse(segments: string[]) {
  const path = segments.join("/");
  if (!segments.length || segments.some((segment) => segment.includes("/")) || !isLegacyPath(path)) {
    return new Response(null, { status: 404 });
  }
  const [media] = await database().select({ url: mediaRedirects.blobUrl }).from(mediaRedirects)
    .where(eq(mediaRedirects.path, path));
  if (!media) return new Response(null, { status: 404 });
  return new Response(null, { status: 302, headers: {
    Location: media.url, "Cache-Control": "public, max-age=300",
  } });
}
