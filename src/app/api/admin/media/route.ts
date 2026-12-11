import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { z } from "zod";
import { adminJson, adminRequest } from "../../../../auth/admin";
import { parseUploadPath } from "../../../../media/policy";
import { attachImage, mediaRecordExists, verifiedUpload } from "../../../../media/server";

const pathname = z.string().max(1024);
const tokenBody = z.object({
  type: z.literal("blob.generate-client-token"),
  payload: z.object({ pathname, clientPayload: z.string().nullish(), multipart: z.boolean() }),
});
const attachmentBody = z.object({ pathname, previous: z.string().max(2048) });

export async function POST(request: Request) {
  const data = tokenBody.safeParse(await request.json().catch(() => null));
  const image = data.success && parseUploadPath(data.data.payload.pathname);
  if (!data.success || !image) return adminJson({ message: "Path gambar tidak valid." }, 422);

  const actor = await adminRequest(request, image.policy.permission);
  if (actor instanceof Response) return actor;
  if (image.owner !== actor.user.id) return adminJson({ message: "Forbidden." }, 403);
  // New forms reserve a UUID before saving. Older records can have non-UUID IDs.
  if (!z.uuid().safeParse(image.id).success && !await mediaRecordExists(image.kind, image.id)) {
    return adminJson({ message: "Konten tidak ditemukan." }, 404);
  }

  try {
    const result = await handleUpload({
      request,
      body: data.data as HandleUploadBody,
      onBeforeGenerateToken: async () => ({
        allowedContentTypes: [image.contentType],
        maximumSizeInBytes: image.policy.maximumSizeInBytes,
        validUntil: Date.now() + 10 * 60 * 1000,
        addRandomSuffix: false,
        allowOverwrite: false,
      }),
    });
    return adminJson(result);
  } catch {
    return adminJson({ message: "Token upload tidak dapat dibuat." }, 503);
  }
}

export async function PATCH(request: Request) {
  const data = attachmentBody.safeParse(await request.json().catch(() => null));
  const image = data.success && parseUploadPath(data.data.pathname);
  if (!data.success || !image) return adminJson({ message: "Path gambar tidak valid." }, 422);

  const actor = await adminRequest(request, image.policy.permission);
  if (actor instanceof Response) return actor;
  if (image.owner !== actor.user.id) return adminJson({ message: "Forbidden." }, 403);

  try {
    const blob = await verifiedUpload(data.data.pathname);
    if (!blob) return adminJson({ message: "Upload belum tersedia atau tidak valid." }, 422);
    const path = await attachImage(image.kind, image.id, data.data.previous, blob);
    return path ? adminJson({ path }) : adminJson({ message: "Gambar sudah berubah. Muat ulang halaman." }, 409);
  } catch {
    return adminJson({ message: "Gambar gagal disimpan." }, 503);
  }
}
