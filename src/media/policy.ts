export const images = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  gif: "image/gif", bmp: "image/bmp", svg: "image/svg+xml",
} as const;

export const mediaPolicy = {
  blog: { permission: "blog.manage", label: "Cover artikel", maximumSizeInBytes: 5 * 1024 * 1024,
    extensions: ["jpg", "jpeg", "png", "webp", "gif", "bmp"] },
  caseStudy: { permission: "case-study.manage", label: "Gambar studi kasus", maximumSizeInBytes: 2 * 1024 * 1024,
    extensions: ["jpg", "jpeg", "png", "webp"] },
  service: { permission: "service.manage", label: "Ikon layanan", maximumSizeInBytes: 2 * 1024 * 1024,
    extensions: ["jpg", "jpeg", "png", "webp", "svg"] },
} as const;

export type MediaKind = keyof typeof mediaPolicy;
export type MediaTarget = { kind: MediaKind; id: string; owner: string };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const segment = /^[a-zA-Z0-9_-]{1,191}$/;

export function isLegacyPath(path: string) {
  return path.length <= 1024 && path.split("/").every((part) =>
    part && part !== "." && part !== ".." && !/[\\\u0000-\u001f\u007f]/.test(part));
}

export function parseUploadPath(path: string) {
  const parts = path.split("/");
  if (parts.length !== 5 || parts[0] !== "cms") return null;
  const [, kind, owner, id, file] = parts;
  if (!Object.hasOwn(mediaPolicy, kind) || !segment.test(owner) || !segment.test(id)) return null;
  const [nonce, extension, extra] = file.split(".");
  const typedKind = kind as MediaKind;
  const policy = mediaPolicy[typedKind];
  if (extra !== undefined || !uuid.test(nonce) || !(policy.extensions as readonly string[]).includes(extension)) return null;
  return { kind: typedKind, owner, id, contentType: images[extension as keyof typeof images], policy };
}

export function uploadPath(target: MediaTarget, filename: string) {
  return `cms/${target.kind}/${target.owner}/${target.id}/${crypto.randomUUID()}.${filename.split(".").at(-1)?.toLowerCase()}`;
}
