import { mediaPolicy } from "../media/policy";

export const contentKinds = {
  blog: { permission: mediaPolicy.blog.permission, label: "Artikel blog" },
  caseStudy: { permission: mediaPolicy.caseStudy.permission, label: "Studi kasus" },
  service: { permission: mediaPolicy.service.permission, label: "Layanan" },
  category: { permission: "service.manage", label: "Kategori" },
} as const;

export type ContentKind = keyof typeof contentKinds;
export type EditorValues = Record<string, string>;

export function isContentKind(kind: string): kind is ContentKind {
  return Object.hasOwn(contentKinds, kind);
}

export function editorLines(value: string, splitCommas = false) {
  return value.split(splitCommas ? /[\r\n,]+/ : /[\r\n]+/).map((line) => line.trim()).filter(Boolean);
}
