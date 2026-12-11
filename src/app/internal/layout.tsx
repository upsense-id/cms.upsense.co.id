import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { adminPage } from "@/auth/admin";
import { accessSections } from "@/auth/access-admin";
import { AdminSidebar, type SidebarEntry } from "@/components/admin-sidebar";
import { contentKinds } from "@/content/kinds";
import { navigationMenus, type NavMenu } from "@/db/access-admin";
import { mediaPolicy } from "@/media/policy";

function link(title: string, href: string): SidebarEntry {
  return { key: href, title, href };
}

function configuredItem(menu: NavMenu): SidebarEntry {
  return { key: String(menu.id), title: menu.title, href: menu.href, children: menu.children.map(configuredItem) };
}

export default async function InternalLayout({ children }: { children: ReactNode }) {
  const { user, access } = await adminPage();
  const { configured, items } = await navigationMenus(access);
  const customGroups = items.map(configuredItem);
  const configuredPaths = new Set<string>();

  function collect(entries: SidebarEntry[]) {
    for (const entry of entries) {
      if (entry.href) configuredPaths.add(entry.href.split(/[?#]/, 1)[0]);
      if (entry.children) collect(entry.children);
    }
  }
  collect(customGroups);

  const dashboard = access.hasPermission("dashboard.view") && !configuredPaths.has("/internal/dashboard")
    ? [link("Dashboard", "/internal/dashboard")] : [];
  const content = configured ? customGroups : Object.entries(contentKinds)
    .filter(([, kind]) => access.hasPermission(kind.permission))
    .map(([key, kind]) => link(kind.label, "/internal/content/" + key));
  const settings = Object.entries(accessSections)
    .filter(([, section]) => access.hasPermission(section.permission))
    .map(([key, section]) => link(section.title, "/internal/" + key));
  if (access.hasPermission("user.manage")) settings.push(link("Pengaturan AI", "/internal/system-config"));
  if (Object.values(mediaPolicy).some(({ permission }) => access.hasPermission(permission))) {
    settings.unshift(link("Gambar konten", "/internal/media"));
  }
  settings.push(link("Ganti password", "/internal/password"));

  const role = access.roles.includes("super-admin") ? "Admin CMS" : access.roles[0]?.replaceAll("-", " ") ?? "Pengguna CMS";
  return <AdminSidebar name={user.name} email={user.email} role={role} defaultOpen={(await cookies()).get("sidebar_state")?.value !== "false"}
    groups={[
      { title: "", items: dashboard },
      { title: configured ? "Navigasi" : "Konten", items: content },
      { title: "Pengaturan", items: settings.filter((entry) => !configuredPaths.has(entry.href!)) },
    ]}>{children}</AdminSidebar>;
}
