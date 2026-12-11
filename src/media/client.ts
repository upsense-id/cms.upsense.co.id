import { upload } from "@vercel/blob/client";
import { parseUploadPath, uploadPath, type MediaTarget } from "./policy";

export async function uploadImage(target: MediaTarget, file: File) {
  const pathname = uploadPath(target, file.name);
  const image = parseUploadPath(pathname);
  if (!image || (file.type && file.type !== image.contentType)) {
    throw new Error("Format gambar tidak didukung.");
  }
  if (file.size < 1 || file.size > image.policy.maximumSizeInBytes) {
    throw new Error("Ukuran gambar melebihi batas atau file kosong.");
  }
  return upload(pathname, file, {
    access: "public",
    handleUploadUrl: "/api/admin/media",
    contentType: image.contentType,
  });
}
