"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { editorLines, type ContentKind, type EditorValues } from "../../../content/kinds";
import { uploadImage } from "../../../media/client";
import { mediaPolicy } from "../../../media/policy";

export function ContentForm({ kind, id, owner, updatedAt, values, categories }: {
  kind: ContentKind; id: string; owner: string; updatedAt?: string | null;
  values: EditorValues; categories: { id: number; name: string }[];
}) {
  const router = useRouter();
  const editing = updatedAt !== undefined;
  const list = "/internal/content/" + kind;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [uploaded, rememberUpload] = useState<{ file: File; pathname: string }>();
  const article = kind === "blog" || kind === "caseStudy";
  const needsCategory = kind === "caseStudy" || kind === "service";
  const initialDate = values.published_at?.slice(0, 16) ?? "";
  const currentColor = /^#[0-9A-Fa-f]{6}$/.test(values.color ?? "") ? values.color : "";
  const field = (name: string, label: string, required = false, rows?: number) =>
    <label>{label}{rows
      ? <Textarea name={name} rows={rows} defaultValue={values[name]} required={required} />
      : <Input name={name} defaultValue={values[name]} required={required} />}</label>;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const string = (name: string) => String(fields.get(name) ?? "");
    const title = string("title");
    setPending(true);
    setError("");

    try {
      let pathname: string | undefined;
      const file = fields.get("file");
      if (kind !== "category" && file instanceof File && file.size) {
        if (uploaded && uploaded.file.name === file.name && uploaded.file.size === file.size &&
          uploaded.file.lastModified === file.lastModified) pathname = uploaded.pathname;
        else {
          pathname = (await uploadImage({ kind, owner, id }, file)).pathname;
          rememberUpload({ file, pathname });
        }
      }
      const seo = { meta_title: string("meta_title"), meta_description: string("meta_description"),
        keywords: editorLines(string("keywords"), kind !== "caseStudy") };
      const date = string("published_at");
      const published_at = date === initialDate ? undefined : date ? new Date(date + ":00Z").toISOString() : null;
      const category_id = string("category_id") ? Number(string("category_id")) : null;
      const sort_order = Number(string("sort_order") || 0);
      const slug = string("slug");
      let data;
      switch (kind) {
        case "blog":
          data = { ...seo, title, slug, published_at, excerpt: string("excerpt"), content: string("content"),
            author_name: string("author_name"), ai_workspace: string("ai_workspace"),
            featured: fields.has("featured"), tags: editorLines(string("tags"), true) };
          break;
        case "caseStudy":
          data = { ...seo, title, slug, published_at, category_id, summary: string("summary"),
            problem: string("problem"), solution: string("solution"),
            outcomes: editorLines(string("outcomes")), tech_stacks: editorLines(string("tech_stacks")) };
          break;
        case "service":
          data = { title, category_id, sort_order, keywords: seo.keywords, description: string("description"),
            color: string("color") || undefined };
          break;
        case "category":
          data = { title, slug, sort_order, type: string("type"), is_active: fields.has("is_active") };
      }
      const response = await fetch("/api/admin/content/" + kind, {
        method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, updated_at: updatedAt, values: data, image: { pathname, url: string("image_url") } }),
      });
      if (!response.ok) throw new Error((await response.json()).message);
      router.push(list);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Perubahan gagal.");
    } finally {
      setPending(false);
    }
  }

  return <section className="admin-panel">
    <form className="admin-form" onSubmit={submit}>
      {field("title", kind === "category" ? "Nama kategori" : "Judul", true)}
      {kind !== "service" && field("slug", "Slug", true)}
      {needsCategory && <label>Kategori<select name="category_id" defaultValue={values.category_id ?? ""} required={!editing}>
        <option value="">{!values.category_id && values.category ? values.category + " (kategori lama)" : "Pilih kategori"}</option>
        {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
      </select></label>}
      {kind === "blog" && <>
        {field("excerpt", "Ringkasan", true, 3)}{field("content", "Isi HTML", true, 12)}
        {field("author_name", "Penulis", true)}{field("ai_workspace", "Brief AI", false, 4)}
        <label className="content-check"><input name="featured" type="checkbox" defaultChecked={values.featured === "true"} /> Sorotan</label>
        {field("tags", "Tag", false, 3)}
      </>}
      {kind === "caseStudy" && <>
        {field("summary", "Ringkasan", true, 3)}{field("problem", "Masalah", true, 5)}{field("solution", "Solusi", true, 5)}
        {field("outcomes", "Hasil (satu per baris)", false, 4)}{field("tech_stacks", "Teknologi (satu per baris)", false, 4)}
      </>}
      {article && <>
        {field("meta_title", "Meta title")}{field("meta_description", "Meta description", false, 3)}
        <label>Tanggal publikasi (UTC)<input name="published_at" type="datetime-local" defaultValue={initialDate} /></label>
      </>}
      {kind === "service" && <>
        {field("description", "Deskripsi", true, 6)}
        <label>Warna (hex)<input name="color" defaultValue={currentColor} pattern="#[0-9a-fA-F]{6}" placeholder="#2563eb" /></label>
      </>}
      {(kind === "service" || kind === "category") && <label>Urutan<input type="number" name="sort_order" min={0}
        max={2147483647} defaultValue={values.sort_order || 0} /></label>}
      {kind === "category" && <>
        <label>Jenis kategori<select name="type" defaultValue={values.type || "case-study"}>
          <option value="case-study">Studi kasus</option><option value="service">Layanan</option>
        </select></label>
        <label className="content-check"><input name="is_active" type="checkbox" defaultChecked={values.is_active !== "false"} /> Aktif</label>
      </>}
      {kind !== "category" && <>
        {field("keywords", "Keyword", false, 3)}
        {values.current_image && <p className="field-help">Gambar saat ini: {values.current_image}</p>}
        <label>{mediaPolicy[kind].label}<input name="file" type="file"
          accept={mediaPolicy[kind].extensions.map((extension) => "." + extension).join(",")} /></label>
        <label>Atau URL gambar<input name="image_url" type="url" /></label>
      </>}
      <div className="form-actions">
        <Button disabled={pending}>{pending ? "Menyimpan…" : "Simpan"}</Button>
        <Button variant="outline" asChild><Link href={list}>Batal</Link></Button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  </section>;
}
