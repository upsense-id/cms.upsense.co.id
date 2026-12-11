import { z } from "zod";

export const accessSections = {
  roles: { title: "Role", permission: "user.manage" },
  permissions: { title: "Permission", permission: "user.manage" },
  menus: { title: "Menu", permission: "menu.manage" },
} as const;

export type AccessSection = keyof typeof accessSections;

export function isAccessSection(value: string): value is AccessSection {
  return Object.hasOwn(accessSections, value);
}

const destinations = [
  { route: "internal.dashboard", paths: ["/internal/dashboard"], permission: "dashboard.view" },
  { route: "internal.blog-posts.index", paths: ["/internal/content/blog", "/internal/blog-posts"], permission: "blog.manage" },
  { route: "internal.blog-posts.create", paths: ["/internal/blog-posts/create"], permission: "blog.manage" },
  { route: "internal.case-studies.index", paths: ["/internal/content/caseStudy", "/internal/case-studies"], permission: "case-study.manage" },
  { route: "internal.categories.index", paths: ["/internal/content/category", "/internal/categories"], permission: "service.manage" },
  { route: "internal.services.index", paths: ["/internal/content/service", "/internal/services"], permission: "service.manage" },
  { route: "internal.roles.index", paths: ["/internal/roles", "/internal/users"], permission: "user.manage" },
  { route: "internal.permissions.index", paths: ["/internal/permissions"], permission: "user.manage" },
  { route: "internal.menus.index", paths: ["/internal/menus"], permission: "menu.manage" },
  { route: "internal.system-config", paths: ["/internal/system-config"], permission: "user.manage" },
];

function safeUrl(value: string) {
  if (/[\\\u0000-\u0020\u007f]/.test(value)) return false;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  const url = URL.parse(value);
  return Boolean(url && /^https?:\/\//i.test(value) && !url.username && !url.password);
}

export function menuTarget(route: string | null, url: string | null) {
  const named = destinations.find((item) => item.route === route);
  if (named) return { href: named.paths[0], permission: named.permission };
  if (!url || !safeUrl(url)) return null;
  const path = url.split(/[?#]/, 1)[0].replace(/\/$/, "");
  const known = destinations.find((item) => item.paths.includes(path));
  return known ? { href: known.paths[0] + url.slice(path.length).replace(/^\//, ""), permission: known.permission }
    : { href: url, permission: undefined };
}

const name = z.string().trim().min(1).max(255);
const optionalLine = z.string().trim().max(255).transform((value) => value || null).nullable();
const description = z.string().trim().transform((value) => value || null).nullable();
export const accessId = z.number().int().positive();
const ids = z.array(accessId).transform((values) => [...new Set(values)]);

export const accessForms = {
  roles: z.object({ name, slug: name, description, isActive: z.boolean(), permissionIds: ids, menuIds: ids }),
  permissions: z.object({ name, slug: name, description, group: optionalLine }),
  menus: z.object({
    title: name, slug: name, route: optionalLine, url: optionalLine, icon: optionalLine,
    parentId: accessId.nullable(), permissionId: accessId.nullable(),
    sortOrder: z.number().int().min(0).max(2147483647), isActive: z.boolean(), roleIds: ids,
  }).refine(({ url }) => url === null || safeUrl(url), { path: ["url"], message: "Gunakan path lokal atau URL HTTP(S)." })
    .refine(({ route, url }) => !route || Boolean(menuTarget(route, url)),
      { path: ["route"], message: "Pilih nama route CMS yang tersedia atau isi URL." }),
};
