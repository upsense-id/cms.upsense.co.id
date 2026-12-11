import { sql } from "drizzle-orm";
import { BookOpenText, BriefcaseBusiness, Plus, Shapes } from "lucide-react";
import Link from "next/link";
import { adminPage } from "@/auth/admin";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { contentKinds } from "@/content/kinds";
import { database, queryRows } from "@/db/client";
import { blogPosts, caseStudies, services } from "@/db/schema";
import { ContentStatus } from "../content/content-status";

export const metadata = { title: "Dashboard" };

const dateFormat = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" });

export default async function DashboardPage() {
  const { access } = await adminPage("dashboard.view");
  const canBlog = access.hasPermission("blog.manage");
  const canCase = access.hasPermission("case-study.manage");
  const canService = access.hasPermission("service.manage");
  const db = database();
  const [totals] = await queryRows<{ blog: number; studies: number; services: number }>(db, sql`
    select (select count(*) from ${blogPosts}) as blog,
           (select count(*) from ${caseStudies}) as studies,
           (select count(*) from ${services}) as services
  `);
  const stats = [
    { label: "Artikel blog", total: totals.blog, Icon: BookOpenText },
    { label: "Studi kasus", total: totals.studies, Icon: BriefcaseBusiness },
    { label: "Layanan", total: totals.services, Icon: Shapes },
  ];
  const canEdit = canBlog || canCase || canService;
  const recent = canEdit ? await queryRows<{
    kind: "blog" | "caseStudy" | "service"; id: string; title: string; status: string; modified: string | Date | null;
  }>(db, sql`
    select 'blog' as kind, id, title, status, date_format(coalesce(updated_at, created_at), '%Y-%m-%dT%H:%i:%s.%fZ') as modified from ${blogPosts} where ${canBlog}
    union all
    select 'caseStudy', id, title, status, date_format(coalesce(updated_at, created_at), '%Y-%m-%dT%H:%i:%s.%fZ') from ${caseStudies} where ${canCase}
    union all
    select 'service', id, title, case when is_active then 'published' else 'draft' end, date_format(coalesce(updated_at, created_at), '%Y-%m-%dT%H:%i:%s.%fZ')
      from ${services} where ${canService}
    order by modified desc, kind, id
    limit 7
  `) : [];

  return <div className="page-stack">
    <div className="page-heading">
      <div><h1>Dashboard</h1><p className="page-description">Ringkasan konten situs</p></div>
      {canBlog && <Button asChild><Link href="/internal/blog-posts/create"><Plus aria-hidden="true" />Artikel baru</Link></Button>}
    </div>
    <dl className="stats">
      {stats.map(({ label, total, Icon }) => <div key={label} className="stat">
        <dt>{label}</dt><dd>{total}</dd>
        <Icon className="stat-icon" aria-hidden="true" />
      </div>)}
    </dl>
    {canEdit && <section className="content-table" aria-labelledby="recent-content">
      <h2 className="recent-heading" id="recent-content">Konten terakhir diperbarui</h2>
      {recent.length ? <Table className="whitespace-nowrap">
        <TableHeader><TableRow>
          <TableHead scope="col">Judul</TableHead><TableHead scope="col" className="hidden sm:table-cell">Jenis</TableHead>
          <TableHead scope="col">Status</TableHead><TableHead scope="col" className="hidden lg:table-cell">Terakhir diubah</TableHead>
        </TableRow></TableHeader>
        <TableBody>{recent.map(({ id, kind, title, status, modified }) => <TableRow key={kind + id}>
          <TableCell><Link className="content-name" href={`/internal/content/${kind}/${encodeURIComponent(id)}`}>{title}</Link>
            <div className="field-help sm:hidden">{contentKinds[kind].label}</div>
          </TableCell>
          <TableCell className="hidden text-muted-foreground sm:table-cell">{contentKinds[kind].label}</TableCell>
          <TableCell><ContentStatus status={status} activeFlag={kind === "service"} /></TableCell>
          <TableCell className="hidden text-muted-foreground lg:table-cell">{modified ? dateFormat.format(new Date(modified)) : "—"}</TableCell>
        </TableRow>)}</TableBody>
      </Table> : <p className="table-empty">Belum ada konten.</p>}
    </section>}
  </div>;
}
