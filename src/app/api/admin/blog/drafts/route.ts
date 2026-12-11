import { z } from "zod";
import { adminJson, adminRequest } from "../../../../../auth/admin";
import { blogValues, image } from "../../../../../content/schema";
import { ContentError, saveBlog } from "../../../../../content/write";

const draftInput = blogValues.extend({
  id: z.uuid(),
  featured: z.boolean().default(false),
  cover_pathname: image.shape.pathname,
  cover_url: image.shape.url,
});

export async function POST(request: Request) {
  const actor = await adminRequest(request, "blog.manage");
  if (actor instanceof Response) return actor;
  const parsed = draftInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return adminJson({ message: "Lengkapi judul, slug, ringkasan, isi, dan nama penulis." }, 422);

  const { id, cover_pathname, cover_url, ...values } = parsed.data;
  try {
    const saved = await saveBlog({
      id, owner: actor.user.id, image: { pathname: cover_pathname, url: cover_url },
    }, values);
    return adminJson({ id: saved.id }, 201);
  } catch (error) {
    if (error instanceof ContentError) return adminJson({ message: error.message }, error.status);
    if ((error as { cause?: { code?: string } }).cause?.code === "ER_DUP_ENTRY") {
      return adminJson({ message: "Slug sudah digunakan." }, 409);
    }
    return adminJson({ message: "Draft gagal disimpan." }, 503);
  }
}
