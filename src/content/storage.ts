import { parseUploadPath, type MediaKind } from "../media/policy";
import { storedImagePath, verifiedUpload } from "../media/server";

export async function contentImage(
  kind: MediaKind, id: string, owner: string,
  input: { pathname?: string; url?: string }, current?: string,
) {
  if (input.pathname) {
    const target = parseUploadPath(input.pathname);
    if (target?.kind !== kind || target.id !== id || target.owner !== owner) return null;
    const blob = await verifiedUpload(input.pathname);
    return blob ? { value: storedImagePath(kind, blob.path), blob } : null;
  }
  if (!input.url) return current ? { value: current } : null;
  const url = URL.parse(input.url);
  return url && ["http:", "https:"].includes(url.protocol) && !url.username && !url.password
    ? { value: input.url } : null;
}
