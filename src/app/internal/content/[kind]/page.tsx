import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { adminPage } from "../../../../auth/admin";
import { contentKinds, isContentKind } from "../../../../content/kinds";
import { listContent } from "../../../../content/queries";
import { ContentStatus } from "../content-status";
import { PublicationControls } from "../publication-controls";

export const metadata = { title: "Publikasi konten" };

export default async function ContentList({
  params, searchParams,
}: {
  params: Promise<{ kind: string }>; searchParams: Promise<{ page?: string | string[] }>;
}) {
  const { kind } = await params;
  if (!isContentKind(kind)) notFound();
  await adminPage(contentKinds[kind].permission);
  const requested = Number((await searchParams).page);
  const page = Number.isInteger(requested) && requested >= 1 && requested <= 100000 ? requested : 1;
  const { rows, hasNext } = await listContent(kind, page);
  const href = "/internal/content/" + kind;
  return <div className="page-stack">
    <div className="page-heading">
      <h1>{contentKinds[kind].label}</h1>
      <Button asChild><Link href={kind === "blog" ? "/internal/blog-posts/create" : href + "/new"}>
        <Plus aria-hidden="true" />{kind === "blog" ? "Artikel baru" : "Tambah " + contentKinds[kind].label.toLowerCase()}
      </Link></Button>
    </div>
    <section className="content-table" aria-label={contentKinds[kind].label}>
      {rows.length ? <Table>
        <TableHeader><TableRow>
          <TableHead scope="col">{kind === "category" ? "Nama" : "Judul"}</TableHead>
          <TableHead scope="col" className="w-20 sm:w-32">Status</TableHead>
          <TableHead scope="col" className="w-12 sm:w-20"><span className="sr-only">Tindakan</span></TableHead>
        </TableRow></TableHeader>
        <TableBody>{rows.map((row) => <TableRow key={row.id}>
          <TableCell><Link className="content-name" href={href + "/" + encodeURIComponent(row.id)}>{row.title}</Link></TableCell>
          <TableCell><ContentStatus status={row.status} activeFlag={kind === "service" || kind === "category"} /></TableCell>
          <TableCell className="text-end">
            <PublicationControls kind={kind} id={row.id} title={row.title} status={row.status} updatedAt={row.updated_at} />
          </TableCell>
        </TableRow>)}</TableBody>
      </Table> : <p className="table-empty">{page === 1 ? "Belum ada konten." : "Halaman ini kosong."}</p>}
    </section>
    {(hasNext || page > 1) && <nav className="pagination" aria-label="Halaman konten">
      <span>Halaman {page}</span>
      <div className="flex flex-wrap gap-2">
        {page > 1 && <Button asChild variant="outline" size="sm">
          <Link href={href + "?page=" + (page - 1)}><ChevronLeft aria-hidden="true" />Sebelumnya</Link>
        </Button>}
        {hasNext && <Button asChild variant="outline" size="sm">
          <Link href={href + "?page=" + (page + 1)}>Berikutnya<ChevronRight aria-hidden="true" /></Link>
        </Button>}
      </div>
    </nav>}
  </div>;
}
