import { put } from "@vercel/blob";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { mediaRedirects } from "../db/media-ai-schema";
import { images, isLegacyPath } from "./policy";

function storagePath(value: string, origin?: string) {
  const candidate = URL.parse(value);
  const path = candidate
    ? (origin && candidate.origin === origin && candidate.pathname.startsWith("/storage/") ? candidate.pathname : "")
    : value;
  try {
    const decoded = decodeURIComponent(path.split(/[?#]/, 1)[0].replace(/^\/?storage\//, ""));
    return isLegacyPath(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

export async function missingMedia(db: NodePgDatabase, origin?: string) {
  const result = await db.execute<{ value: string; type: string }>(sql`
    select cover_image as value, 'blog' as type from blog_posts
    union all select hero_image, 'image' from case_studies
    union all select icon, 'image' from services
    union all select content, 'html' from blog_posts
  `);
  const expected = new Set<string>();
  for (const { value, type } of result.rows) {
    if (type === "blog" && !/^(?:https?:\/\/|\/?storage\/)/i.test(value)) continue;
    const paths = type === "html"
      ? [...value.matchAll(/\b(?:src|href)\s*=\s*["']((?:https?:\/\/[^/"']+)?\/storage\/[^"']+)["']/gi)]
        .map((match) => match[1])
      : [value];
    for (const item of paths) {
      const path = storagePath(item, origin);
      if (path) expected.add(path);
    }
  }
  const uploaded = new Set((await db.select({ path: mediaRedirects.path }).from(mediaRedirects)).map((row) => row.path));
  return [...expected].filter((path) => !uploaded.has(path)).sort();
}

export async function migrateMedia(db: NodePgDatabase, root: string, upload: typeof put = put) {
  let uploaded = 0;
  let skipped = 0;

  async function visit(folder: string, prefix: string) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const relative = prefix + entry.name;
      if (!isLegacyPath(relative)) continue;
      const source = join(folder, entry.name);
      if (entry.isDirectory()) {
        await visit(source, relative + "/");
      } else if (entry.isFile()) {
        const extension = entry.name.split(".").at(-1)?.toLowerCase() ?? "";
        if (!Object.hasOwn(images, extension)) continue;
        const bytes = await readFile(source);
        const checksum = createHash("sha256").update(bytes).digest("hex");
        const [known] = await db.select({ checksum: mediaRedirects.checksum }).from(mediaRedirects)
          .where(eq(mediaRedirects.path, relative));
        if (known?.checksum === checksum) {
          skipped++;
          continue;
        }

        const { url } = await upload("legacy/" + checksum + "/" + relative, bytes, {
          access: "public", contentType: images[extension as keyof typeof images],
          addRandomSuffix: false, allowOverwrite: true,
        });
        await db.insert(mediaRedirects).values({ path: relative, blobUrl: url, checksum })
          .onConflictDoUpdate({ target: mediaRedirects.path, set: { blobUrl: url, checksum } });
        uploaded++;
      }
    }
  }
  await visit(root, "");
  return { uploaded, skipped };
}
