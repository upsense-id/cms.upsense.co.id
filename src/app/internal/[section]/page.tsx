import Link from "next/link";
import { Plus } from "lucide-react";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { accessId, accessSections, isAccessSection } from "../../../auth/access-admin";
import { adminPage } from "../../../auth/admin";
import { accessCatalog } from "../../../db/access-admin";
import { AccessForm } from "./access-form";

type Props = {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ edit?: string | string[] }>;
};

export async function generateMetadata({ params }: Props) {
  const { section } = await params;
  return { title: isAccessSection(section) ? accessSections[section].title : "CMS Upsense" };
}

export default async function AccessPage({ params, searchParams }: Props) {
  const { section } = await params;
  if (!isAccessSection(section)) notFound();
  const { title, permission } = accessSections[section];
  await adminPage(permission);
  const selected = (await searchParams).edit;
  const id = typeof selected === "string" ? accessId.safeParse(Number(selected)).data : undefined;
  if (selected !== undefined && id === undefined) notFound();
  const catalog = await accessCatalog();
  const entries = catalog[section];
  const entry = entries.find((row) => row.id === id);
  if (id !== undefined && !entry) notFound();

  const base = "/internal/" + section;
  return <div className="page-stack">
    <div className="page-heading">
      <h1>{title}</h1>
      {entry && <Button asChild variant="outline"><Link href={base}><Plus aria-hidden="true" />Tambah {title.toLowerCase()}</Link></Button>}
    </div>
    <div className="admin-grid">
      <section className="admin-panel">
        <h2>Daftar {title.toLowerCase()}</h2>
        {entries.length > 0 ? <ul className="access-list">
          {entries.map((item) => <li key={item.id}>
            <Link aria-current={item.id === id ? "page" : undefined} href={`${base}?edit=${item.id}`}>
              {"name" in item ? item.name : item.title}
              <span>{item.slug}{"isActive" in item && !item.isActive ? " · Nonaktif" : ""}</span>
            </Link>
          </li>)}
        </ul> : <p className="field-help">Belum ada {title.toLowerCase()}.</p>}
      </section>
      <section className="admin-panel">
        <h2>{entry ? "Edit" : "Tambah"} {title.toLowerCase()}</h2>
        <AccessForm key={id ?? "new"} section={section} catalog={catalog} id={id} />
      </section>
    </div>
  </div>;
}
