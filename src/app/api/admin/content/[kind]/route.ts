import { z } from "zod";
import { adminJson, adminRequest } from "../../../../../auth/admin";
import { contentKinds, isContentKind, type ContentKind } from "../../../../../content/kinds";
import { blogValues, caseStudyValues, categoryValues, changeVisibility, removeRecord, saveEnvelope, serviceValues, status } from "../../../../../content/schema";
import { ContentError, removeContent, saveBlog, saveCaseStudy, saveCategory, saveService, setPublication } from "../../../../../content/write";

type Context = { params: Promise<{ kind: string }> };
const blogUpdate = blogValues.extend({ publication_status: status.optional() });

function resultError(error: unknown) {
  if (error instanceof ContentError) return adminJson({ message: error.message }, error.status);
  const code = (error as { cause?: { code?: string } }).cause?.code;
  if (code === "ER_DUP_ENTRY") return adminJson({ message: "ID atau slug sudah digunakan." }, 409);
  if (code === "ER_NO_REFERENCED_ROW_2") return adminJson({ message: "Data terkait sudah berubah. Muat ulang halaman." }, 409);
  return adminJson({ message: "Perubahan konten gagal disimpan." }, 503);
}

async function save(kind: ContentKind, owner: string, body: unknown, editing: boolean) {
  const request = saveEnvelope.safeParse(body);
  if (!request.success) return adminJson({ message: "Data konten tidak valid." }, 422);
  const { id, updated_at, image, values } = request.data;
  if (editing && (!id || updated_at === undefined)) return adminJson({ message: "Data versi konten tidak lengkap." }, 422);
  if (!editing && (kind === "blog" || (kind !== "category" && !z.uuid().safeParse(id).success))) {
    return adminJson({ message: "Data konten baru tidak valid." }, 422);
  }
  if (kind === "category" && editing && !/^[1-9]\d*$/.test(id!)) {
    return adminJson({ message: "ID kategori tidak valid." }, 422);
  }
  const input = { id: id ?? "", owner, updated_at: editing ? updated_at : undefined, image };
  const invalid = () => adminJson({ message: "Periksa kembali isian wajib konten." }, 422);
  const done = (id: string) => adminJson({ id }, editing ? 200 : 201);
  switch (kind) {
    case "blog": {
      const fields = blogUpdate.safeParse(values);
      if (!fields.success) return invalid();
      const { publication_status, ...article } = fields.data;
      return adminJson(await saveBlog(input, article, publication_status));
    }
    case "caseStudy": {
      const fields = caseStudyValues.safeParse(values);
      return fields.success ? done(await saveCaseStudy(input, fields.data)) : invalid();
    }
    case "service": {
      const fields = serviceValues.safeParse(values);
      return fields.success ? done(await saveService(input, fields.data)) : invalid();
    }
    case "category": {
      const fields = categoryValues.safeParse(values);
      return fields.success ? done(await saveCategory(input, fields.data)) : invalid();
    }
  }
}

async function mutate(request: Request, context: Context) {
  const { kind } = await context.params;
  if (!isContentKind(kind)) return adminJson({ message: "Jenis konten tidak ditemukan." }, 404);
  const actor = await adminRequest(request, contentKinds[kind].permission);
  if (actor instanceof Response) return actor;
  const input: unknown = await request.json().catch(() => null);
  try {
    if (request.method === "POST" || request.method === "PUT") {
      return await save(kind, actor.user.id, input, request.method === "PUT");
    }
    if (request.method === "PATCH") {
      const change = changeVisibility.safeParse(input);
      if (!change.success) return adminJson({ message: "Status publikasi tidak valid." }, 422);
      await setPublication(kind, change.data.id, change.data.updated_at, change.data.status);
      return adminJson({ success: true });
    }
    const removal = removeRecord.safeParse(input);
    if (!removal.success) return adminJson({ message: "Data konten tidak valid." }, 422);
    await removeContent(kind, removal.data.id, removal.data.updated_at);
    return adminJson({ success: true });
  } catch (error) {
    return resultError(error);
  }
}

export { mutate as POST, mutate as PUT, mutate as PATCH, mutate as DELETE };
