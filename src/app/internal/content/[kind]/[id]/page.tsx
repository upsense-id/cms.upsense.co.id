import { randomUUID } from "node:crypto";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { listAiConfigs } from "@/ai/config";
import { adminPage } from "../../../../../auth/admin";
import { contentKinds, isContentKind } from "../../../../../content/kinds";
import { categoryOptions, readContent } from "../../../../../content/queries";
import { ContentForm } from "../../content-form";
import { DraftEditor } from "../../../blog-posts/create/draft-editor";

export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }) {
  return { title: (await params).kind === "blog" ? "Edit artikel" : "Editor konten" };
}

export default async function EditContent({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  if (!isContentKind(kind)) notFound();
  const { user, access } = await adminPage(contentKinds[kind].permission);
  const editing = id !== "new";
  if (!editing && kind === "blog") redirect("/internal/blog-posts/create");
  const saved = editing ? await readContent(kind, id) : null;
  if (editing && !saved) notFound();
  if (kind === "blog" && saved) {
    const models = await listAiConfigs();
    return <DraftEditor key={id} id={id} owner={user.id} name={user.name} initial={saved}
      models={models.map(({ id, name }) => ({ id, name }))} canConfigureAi={access.hasPermission("user.manage")} />;
  }
  const existingCategory = Number(saved?.values.category_id) || undefined;
  const categories = kind === "caseStudy" || kind === "service"
    ? await categoryOptions(kind === "caseStudy" ? "case-study" : "service", existingCategory) : [];
  return <div className="page-stack editor-column">
    <div className="space-y-3"><Link className="page-back" href={"/internal/content/" + kind}>
      <ArrowLeft className="size-4" aria-hidden="true" />{contentKinds[kind].label}
    </Link>
    <h1>{editing ? "Edit " : "Tambah "}{contentKinds[kind].label.toLowerCase()}</h1></div>
    <ContentForm kind={kind} id={editing ? id : randomUUID()} owner={user.id}
      updatedAt={saved?.updated_at} values={saved?.values ?? {}} categories={categories} />
  </div>;
}
