"use client";

import {
  BookOpenText, BriefcaseBusiness, FolderOpen, Images, KeyRound, LayoutDashboard,
  ListTree, LockKeyhole, PanelTop, Settings2, ShieldCheck, Shapes, UsersRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage } from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarMenuSub,
  SidebarMenuSubButton, SidebarMenuSubItem, SidebarProvider, SidebarRail, SidebarTrigger, useSidebar,
} from "@/components/ui/sidebar";
import { LogoutButton } from "@/app/internal/dashboard/logout-button";

const icons = {
  "/internal/dashboard": LayoutDashboard,
  "/internal/content/blog": BookOpenText,
  "/internal/content/caseStudy": BriefcaseBusiness,
  "/internal/content/service": Shapes,
  "/internal/content/category": FolderOpen,
  "/internal/media": Images,
  "/internal/roles": UsersRound,
  "/internal/permissions": ShieldCheck,
  "/internal/menus": ListTree,
  "/internal/system-config": Settings2,
  "/internal/password": KeyRound,
};

export type SidebarEntry = { key: string; title: string; href: string | null; children?: SidebarEntry[] };
export type NavigationGroup = { title: string; items: SidebarEntry[] };

function entryPath(href: string) {
  return href.split(/[?#]/, 1)[0];
}

function activePath(href: string, current: string) {
  const path = entryPath(href);
  return current === path || current.startsWith(path + "/");
}

function isArticleEditor(pathname: string) {
  return pathname === "/internal/blog-posts/create" || /^\/internal\/content\/blog\/[^/]+$/.test(pathname);
}

const editorLabels: Record<string, string> = {
  "Blog Posts": "Artikel blog", "Case Studies": "Studi kasus", Categories: "Kategori", Services: "Layanan", Menus: "Menu",
};

function editorGroups(groups: NavigationGroup[]) {
  return groups.flatMap((group) => {
    if (group.title === "") return [{ ...group, title: "Navigasi" }];
    if (group.title !== "Navigasi") return [group];
    const sections = group.items.filter((item) => !item.href && item.children?.length && /^(content|system)$/i.test(item.title));
    return [
      { title: "Navigasi", items: group.items.filter((item) => !sections.includes(item)) },
      ...sections.map((item) => ({
        title: item.title.toLowerCase() === "content" ? "Konten" : "Sistem",
        items: item.children!.map((entry) => ({ ...entry, title: editorLabels[entry.title] ?? entry.title })),
      })),
    ];
  }).filter((group) => group.items.length);
}

function SidebarItems({ items, nested = false }: { items: SidebarEntry[]; nested?: boolean }) {
  const pathname = usePathname();
  const current = pathname === "/internal/blog-posts/create" ? "/internal/content/blog/new" : pathname;
  const { setOpenMobile } = useSidebar();
  const Item = nested ? SidebarMenuSubItem : SidebarMenuItem;
  const Menu = nested ? SidebarMenuSub : SidebarMenu;

  return <Menu>
    {items.map(({ key, title, href, children }) => {
      const Icon = href ? icons[entryPath(href) as keyof typeof icons] ?? PanelTop : null;
      const active = href ? activePath(href, current) : false;
      return <Item key={key}>
        {href ? nested
          ? <SidebarMenuSubButton asChild isActive={active}>
            <Link href={href} onClick={() => setOpenMobile(false)} aria-current={active ? "page" : undefined}><span>{title}</span></Link>
          </SidebarMenuSubButton>
          : <SidebarMenuButton asChild tooltip={title} isActive={active}>
            <Link href={href} onClick={() => setOpenMobile(false)} aria-current={active ? "page" : undefined}>
              {Icon && <Icon aria-hidden="true" />}<span>{title}</span>
            </Link>
          </SidebarMenuButton>
          : <div className="sidebar-branch-label">{title}</div>}
        {children?.length ? <SidebarItems items={children} nested /> : null}
      </Item>;
    })}
  </Menu>;
}

function AccountFooter({ name, subtitle }: { name: string; subtitle: string }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]?.toUpperCase()).join("");
  return <SidebarFooter className="sidebar-account">
    <Avatar className="size-8"><AvatarFallback>{initials || <LockKeyhole className="size-4" />}</AvatarFallback></Avatar>
    <div className="sidebar-account-info"><strong>{name}</strong><span>{subtitle}</span></div>
    <LogoutButton compact />
  </SidebarFooter>;
}

function WorkspaceHeader() {
  const pathname = usePathname();
  const labels = {
    "/internal/dashboard": "Dashboard", "/internal/content/blog": "Artikel blog",
    "/internal/content/caseStudy": "Studi kasus", "/internal/content/service": "Layanan",
    "/internal/content/category": "Kategori", "/internal/blog-posts/create": "Konten / Artikel blog",
    "/internal/media": "Gambar konten", "/internal/system-config": "Pengaturan / Pengaturan AI",
    "/internal/roles": "Role", "/internal/permissions": "Permission", "/internal/menus": "Menu",
    "/internal/password": "Pengaturan / Ganti password",
  };
  const label = isArticleEditor(pathname) ? "Konten / Artikel blog"
    : Object.entries(labels).find(([path]) => activePath(path, pathname))?.[1] ?? "CMS";
  return <header className="workspace-header">
    <SidebarTrigger aria-label="Buka atau tutup navigasi" />
    <Separator orientation="vertical" className="data-[orientation=vertical]:h-5" />
    <Breadcrumb><BreadcrumbList><BreadcrumbItem><BreadcrumbPage>{label}</BreadcrumbPage></BreadcrumbItem></BreadcrumbList></Breadcrumb>
  </header>;
}

export function AdminSidebar({ children, name, email, role, groups, defaultOpen }: {
  children: ReactNode; name: string; email: string; role: string; groups: NavigationGroup[]; defaultOpen: boolean;
}) {
  const pathname = usePathname();
  const settings = pathname === "/internal/system-config" || pathname === "/internal/password";
  const pencil = settings || isArticleEditor(pathname);
  return <SidebarProvider defaultOpen={defaultOpen} className={pencil ? `article-workspace${settings ? " settings-workspace" : ""}` : undefined}
    style={pencil ? { "--sidebar-width": "13rem" } as CSSProperties : undefined}>
    <Sidebar collapsible="icon" className="cms-sidebar">
      <SidebarHeader className="sidebar-brand">
        <span aria-hidden="true" className="brand-mark"><Shapes className="size-5" /></span>
        <span className="sidebar-brand-name">Upsense <span>CMS</span></span>
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="Menu CMS" className="grid gap-2">
          {(pencil ? editorGroups(groups) : groups).map(({ title, items }, index) => items.length ? <SidebarGroup key={title + index}>
            {title && <SidebarGroupLabel>{title}</SidebarGroupLabel>}
            <SidebarGroupContent><SidebarItems items={items} /></SidebarGroupContent>
          </SidebarGroup> : null)}
        </nav>
      </SidebarContent>
      <AccountFooter name={name} subtitle={pencil ? role : email} />
      <SidebarRail />
    </Sidebar>
    <SidebarInset className="workspace">
      <a className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:p-2 focus:bg-background" href="#cms-content">Lewati navigasi</a>
      <WorkspaceHeader />
      <div id="cms-content" className="workspace-content" tabIndex={-1}>{children}</div>
    </SidebarInset>
  </SidebarProvider>;
}
