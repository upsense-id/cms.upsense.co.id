"use client";

import { useEditor } from "@tiptap/react";
import { ArrowLeft, Eye, Save, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Tabs } from "radix-ui";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { blogSlug, draftSchema, type Draft } from "@/ai/draft";
import { consumeEvents } from "@/ai/events";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { editorLines } from "@/content/kinds";
import type { EditorValues } from "@/content/kinds";
import { uploadImage } from "@/media/client";
import { mediaPolicy } from "@/media/policy";
import { articleExtensions, ArticleBody, ArticlePreview } from "./article-body";

const blogPath = "/internal/content/blog";
const workspaceModes = {
  draft: { label: "Draft", action: "Buat draf dengan AI", field: "Brief atau keyword", hint: "Contoh: studi kasus implementasi sistem BOM untuk manufaktur." },
  revision: { label: "Revisi", action: "Buat usulan revisi", field: "Arahan revisi", hint: "Contoh: persingkat pembuka dan pertahankan istilah teknis." },
  seo: { label: "SEO", action: "Buat saran SEO", field: "Arahan SEO", hint: "Contoh: utamakan kata kunci sistem BOM manufaktur." },
} as const;
type WorkspaceMode = keyof typeof workspaceModes;
type PublicationStatus = "draft" | "published" | "archived";
const publicationLabels = { draft: "Draf", published: "Tayang", archived: "Diarsipkan" } as const;
const opening = /<p(?:\s[^>]*)?>[\s\S]*?<\/p\s*>/i;

export function DraftEditor({ id, owner, name, models, canConfigureAi, initial }: {
  id: string; owner: string; name: string; models: { id: number; name: string }[]; canConfigureAi: boolean;
  initial?: { values: EditorValues; updated_at: string | null };
}) {
  const router = useRouter();
  const editing = !!initial;
  const heading = editing ? "Edit artikel" : "Tambah artikel";
  const existing = initial?.values;
  const [version, setVersion] = useState(initial?.updated_at ?? null);
  const [publication, setPublication] = useState({
    status: existing?.status === "published" || existing?.status === "archived" ? existing.status as PublicationStatus : "draft" as const,
    date: existing?.published_at ?? "",
    image: existing?.current_image ?? "",
  });
  const [nextStatus, setNextStatus] = useState<PublicationStatus>(publication.status);
  const [fields, setFields] = useState({
    title: existing?.title ?? "", slug: existing?.slug ?? "", excerpt: existing?.excerpt ?? "",
    author_name: existing?.author_name ?? name, tags: existing?.tags ?? "", meta_title: existing?.meta_title ?? "",
    meta_description: existing?.meta_description ?? "", keywords: existing?.keywords ?? "",
    coverUrl: "", publishedAt: publication.date.slice(0, 16), featured: existing?.featured === "true",
  });
  const [html, setHtml] = useState(existing?.content ?? "");
  const [tab, setTab] = useState("editor");
  const [preview, setPreview] = useState<"article" | "suggestion" | null>(null);
  const [saving, setSaving] = useState(false);
  const saveInFlight = useRef(false);
  const [saveError, setSaveError] = useState("");
  const [saveNotice, setSaveNotice] = useState("");
  const [cover, setCover] = useState<File>();
  const coverInput = useRef<HTMLInputElement>(null);
  const uploaded = useRef<{ file: File; pathname: string } | null>(null);
  const [mode, setMode] = useState<WorkspaceMode>(editing ? "revision" : "draft");
  const [scope, setScope] = useState<"opening" | "article">("opening");
  const [model, setModel] = useState(models[0]?.id ?? 0);
  const [notes, setNotes] = useState({ draft: existing?.ai_workspace ?? "", revision: "", seo: "" });
  const [suggestion, setSuggestion] = useState<{ mode: WorkspaceMode; data: Draft; source: string; openingOnly: boolean }>();
  const [generating, setGenerating] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiStatus, setAiStatus] = useState("");
  const editor = useEditor({
    extensions: articleExtensions,
    content: existing?.content ?? "",
    immediatelyRender: false,
    editorProps: { attributes: { role: "textbox", "aria-label": "Isi artikel", "aria-multiline": "true" } },
    onUpdate: ({ editor }) => setHtml(editor.isEmpty ? "" : editor.getHTML()),
  });
  useEffect(() => { editor?.setEditable(!saving, false); }, [editor, saving]);

  function field<K extends keyof typeof fields>(key: K, value: typeof fields[K]) {
    setFields((current) => ({ ...current, [key]: value }));
  }

  async function generate() {
    if (generating || saving) return;
    const instruction = notes[mode].trim();
    if (!model || !instruction) {
      setAiError("Pilih model dan isi brief atau arahan.");
      return;
    }
    if ((mode === "revision" && !html.trim()) || (mode === "seo" && !fields.title.trim())) {
      setAiError(mode === "revision" ? "Tulis isi artikel sebelum meminta revisi." : "Isi judul artikel sebelum meminta saran SEO.");
      return;
    }
    const openingOnly = editing && mode === "revision" && scope === "opening";
    const source = openingOnly ? html.match(opening)?.[0] ?? "" : html;
    if (openingOnly && !source) {
      setAiError("Paragraf pembuka belum ada. Tulis pembuka atau pilih seluruh artikel.");
      return;
    }
    const workspace = mode === "draft" ? instruction : JSON.stringify({
      topic: fields.title,
      primary_keyword: fields.title,
      research_required: false,
      existing_article: { title: fields.title, excerpt: fields.excerpt, content: source },
      editorial_instruction: mode === "revision"
        ? (openingOnly ? "Revisi hanya paragraf pembuka. Kembalikan hasil dalam satu tag p pada field content. "
          : "Revisi naskah sesuai arahan berikut. ") + "Pertahankan fakta yang tersedia. " + instruction
        : "Usulkan meta title, meta description dan keyword untuk artikel ini. " + instruction,
    });
    if (workspace.length > 50000) {
      setAiError("Brief dan naskah terlalu panjang. Persingkat sebelum mengirim ke AI.");
      return;
    }

    setGenerating(true);
    setSuggestion(undefined);
    setAiError("");
    setAiStatus("Menghubungi model…");
    try {
      const response = await fetch("/api/admin/blog/generate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ai_workspace: workspace, ai_config: model }),
      });
      if (!response.ok) throw new Error((await response.json()).message);
      if (!response.body) throw new Error("Model tidak mengirimkan respons.");
      let result: Draft | undefined;
      await consumeEvents(response.body, (data) => {
        const event = JSON.parse(data);
        if (event.type === "chunk") setAiStatus("Model sedang menulis…");
        if (event.type === "error") throw new Error(event.message);
        if (event.type === "done") result = draftSchema.parse(event.data);
      });
      if (!result) throw new Error("Respons model belum lengkap.");
      if (openingOnly && !opening.test(result.content)) throw new Error("Model belum menghasilkan paragraf pembuka yang bisa diterapkan.");
      setSuggestion({ mode, data: result, source, openingOnly });
      setAiStatus("Hasil siap ditinjau.");
    } catch (failure) {
      setAiStatus("");
      setAiError(failure instanceof Error ? failure.message : "Pembuatan saran gagal.");
    } finally {
      setGenerating(false);
    }
  }

  function applySuggestion() {
    if (!suggestion) return;
    const { data } = suggestion;
    if (suggestion.mode === "seo") {
      setFields((current) => ({ ...current, meta_title: data.meta_title, meta_description: data.meta_description, keywords: data.keywords.join(", ") }));
      setTab("seo");
    } else {
      let content = data.content;
      if (suggestion.mode === "revision") {
        const current = suggestion.openingOnly ? html.match(opening)?.[0] : html;
        if (current !== suggestion.source) {
          setAiError("Naskah sudah berubah. Buat saran baru sebelum menerapkannya.");
          return;
        }
        if (suggestion.openingOnly) content = html.replace(opening, () => data.content.match(opening)![0]);
        else field("excerpt", data.excerpt);
      } else {
        setFields((current) => ({ ...current, title: data.title, slug: data.slug, excerpt: data.excerpt, tags: data.tags.join(", "),
          meta_title: data.meta_title, meta_description: data.meta_description, keywords: data.keywords.join(", ") }));
      }
      editor?.commands.setContent(content, { emitUpdate: false });
      setHtml(content);
    }
    setSuggestion(undefined);
    setAiError("");
    setAiStatus(suggestion.mode === "seo" ? "Saran SEO sudah diterapkan." : "Saran sudah dimasukkan ke editor.");
  }

  async function save() {
    if (saveInFlight.current || generating || preview) return;
    setSaveError("");
    setSaveNotice("");
    const slug = fields.slug.trim() || blogSlug(fields.title);
    if (!fields.title.trim() || !fields.excerpt.trim() || !html.trim()) {
      setTab("editor");
      setSaveError("Isi judul, ringkasan, dan naskah artikel sebelum menyimpan.");
      return;
    }
    if (!slug || !fields.author_name.trim() || !(cover || fields.coverUrl.trim() || publication.image)) {
      setTab("details");
      setSaveError("Isi slug, nama penulis, dan cover artikel sebelum menyimpan.");
      return;
    }
    const coverUrl = fields.coverUrl.trim();
    if (!cover && coverUrl && !["https:", "http:"].includes(URL.parse(coverUrl)?.protocol ?? "")) {
      setTab("details");
      setSaveError("URL cover harus diawali https:// atau http://.");
      return;
    }

    saveInFlight.current = true;
    setSaving(true);
    try {
      let cover_pathname: string | undefined;
      if (cover) {
        if (uploaded.current?.file === cover) cover_pathname = uploaded.current.pathname;
        else {
          cover_pathname = (await uploadImage({ id, owner, kind: "blog" }, cover)).pathname;
          uploaded.current = { file: cover, pathname: cover_pathname };
        }
      }
      const { title, excerpt, author_name, meta_title, meta_description, tags, keywords, featured, publishedAt } = fields;
      const published_at = editing && publishedAt === publication.date.slice(0, 16)
        ? undefined : publishedAt ? new Date(publishedAt + "Z").toISOString() : null;
      const values = { title, slug, excerpt, author_name, content: html, meta_title, meta_description,
        tags: editorLines(tags, tags !== existing?.tags), keywords: editorLines(keywords, keywords !== existing?.keywords),
        ai_workspace: notes.draft, featured, published_at };
      const publication_status = nextStatus !== publication.status ? nextStatus : undefined;
      const response = await fetch(editing ? "/api/admin/content/blog" : "/api/admin/blog/drafts", {
        method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? {
          id, updated_at: version, image: { url: coverUrl, pathname: cover_pathname },
          values: { ...values, publication_status },
        } : { ...values, id, cover_url: coverUrl, cover_pathname }),
      });
      const saved = await response.json();
      if (!response.ok) throw new Error(saved.message);
      if (!editing) {
        router.push(blogPath + "/" + id);
        return;
      }
      setVersion(saved.updated_at);
      setPublication({ status: saved.status, date: saved.published_at ?? "", image: saved.current_image });
      setNextStatus(saved.status);
      setFields((current) => ({ ...current, slug, coverUrl: "", publishedAt: saved.published_at?.slice(0, 16) ?? "" }));
      setCover(undefined);
      if (coverInput.current) coverInput.current.value = "";
      setSaveNotice(publication_status === "published" ? "Artikel terbit." : "Perubahan disimpan.");
      router.refresh();
    } catch (failure) {
      setSaveError(failure instanceof Error ? failure.message : "Draf gagal disimpan.");
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }

  const saveShortcut = useEffectEvent(() => void save());
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        saveShortcut();
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);

  const comparing = preview === "suggestion" && suggestion?.mode === "revision";
  const previewArticle = preview === "suggestion" ? suggestion?.data ?? fields : fields;
  const previewHtml = preview === "suggestion" ? suggestion?.openingOnly
    ? suggestion.data.content.match(opening)?.[0] ?? "" : suggestion?.data.content ?? "" : html;

  return <div className="article-compose" data-editing={editing}>
    <nav className="compose-crumb" aria-label="Lokasi halaman">
      <Link href={blogPath}><ArrowLeft aria-hidden="true" />Artikel blog</Link><span aria-hidden="true">/</span>
      <span aria-current="page">{heading}</span>
    </nav>
    <div className="compose-heading">
      <div><h1>{heading}</h1><Badge variant="secondary" className="compose-badge">
        {editing ? publicationLabels[publication.status] : "Draf baru"}
      </Badge></div>
      <div className="compose-actions">
        <Button variant="outline" type="button" onClick={() => setPreview("article")}><Eye aria-hidden="true" />Pratinjau</Button>
        <Button type="button" disabled={saving || generating} onClick={() => void save()}><Save aria-hidden="true" />
          {saving ? "Menyimpan…" : !editing ? "Simpan draf"
            : nextStatus === "published" && publication.status !== "published" ? "Terbitkan" : "Simpan perubahan"}
        </Button>
      </div>
    </div>
    {saveError && <p className="form-error" role="alert">{saveError}</p>}
    {saveNotice && <p className="form-success" role="status">{saveNotice}</p>}
    <Tabs.Root value={tab} onValueChange={setTab}>
      <Tabs.List className="compose-tabs" aria-label="Bagian artikel">
        <Tabs.Trigger value="editor">Editor</Tabs.Trigger>
        <Tabs.Trigger value="details">Detail &amp; publikasi</Tabs.Trigger>
        <Tabs.Trigger value="seo">SEO</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="editor" forceMount hidden={tab !== "editor"} className="compose-grid">
        <div className="compose-column">
          <section className="compose-panel compose-title-panel">
            <label htmlFor="compose-title">Judul artikel</label>
            {editing ? <Textarea id="compose-title" className="compose-edit-title" value={fields.title} disabled={saving} maxLength={500}
              rows={1} placeholder="Tulis judul artikel…" onChange={(e) => field("title", e.target.value)} />
              : <Input id="compose-title" value={fields.title} disabled={saving} maxLength={500}
                placeholder="Tulis judul artikel…" onChange={(e) => field("title", e.target.value)} />}
            <Textarea aria-label="Ringkasan artikel" value={fields.excerpt} disabled={saving} maxLength={5000} rows={1}
              placeholder="Tambahkan ringkasan singkat untuk daftar artikel." onChange={(e) => field("excerpt", e.target.value)} />
          </section>
          <ArticleBody editor={editor} html={html} onHtmlChange={setHtml} locked={saving} />
        </div>
        <aside className="compose-panel compose-ai" aria-labelledby="compose-ai-title">
          <div className="compose-ai-title">
            <span aria-hidden="true"><Sparkles /></span><h2 id="compose-ai-title">AI Workspace</h2>
          </div>
          <p className="compose-description">Buat draf atau revisi tulisan tanpa meninggalkan editor.</p>
          <Tabs.Root value={mode} onValueChange={(value) => { setMode(value as WorkspaceMode); setAiError(""); }}>
            <Tabs.List className="compose-tabs compose-ai-tabs" aria-label="Bantuan AI">
              {Object.entries(workspaceModes).map(([key, item]) =>
                <Tabs.Trigger key={key} value={key} disabled={generating || saving}>{item.label}</Tabs.Trigger>)}
            </Tabs.List>
            <Tabs.Content value={mode}><fieldset className="compose-fields" disabled={generating || saving}>
              <label>Model<select value={model || ""} onChange={(e) => setModel(Number(e.target.value))}>
                {!models.length && <option value="">Belum ada model</option>}
                {models.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              </select></label>
              {editing && mode === "revision" && <label>Cakupan<select value={scope} onChange={(e) => {
                setScope(e.target.value === "opening" ? "opening" : "article");
                setAiError("");
              }}>
                <option value="opening">Paragraf pembuka</option>
                <option value="article">Seluruh artikel</option>
              </select></label>}
              <label>{editing && mode === "revision" ? "Instruksi revisi" : workspaceModes[mode].field}
                <Textarea value={notes[mode]} maxLength={50000} rows={4} placeholder={workspaceModes[mode].hint}
                  onChange={(e) => setNotes({ ...notes, [mode]: e.target.value })} />
              </label>
              {mode === "draft" && <div className="compose-suggestions">
                {Object.entries({ "Studi kasus": "Tulis studi kasus tentang ", Panduan: "Tulis panduan praktis tentang " })
                  .map(([text, starter]) => <Button key={text} type="button" size="sm" variant="secondary"
                    onClick={() => setNotes({ ...notes, draft: starter })}>{text}</Button>)}
              </div>}
              <Button type="button" className="w-full" disabled={!models.length} onClick={() => void generate()}>
                <Sparkles aria-hidden="true" />{generating ? "Memproses…" : editing && mode === "revision" ? "Buat versi baru" : workspaceModes[mode].action}
              </Button>
            </fieldset></Tabs.Content>
          </Tabs.Root>
          {!models.length && canConfigureAi && <Link className="compose-link" href="/internal/system-config">Tambahkan model AI</Link>}
          {aiError && <p className="form-error" role="alert">{aiError}</p>}
          <div className="compose-ai-result">
            <div className="compose-result-heading">
              <h3>{editing && mode === "revision" ? "Saran revisi" : "Hasil AI"}</h3>
              {suggestion?.mode === "revision" && <Badge variant="secondary" className="compose-badge">Belum diterapkan</Badge>}
            </div>
            <div className="compose-result-box">
              {suggestion ? <>
                {suggestion.mode !== "revision" &&
                  <strong>{suggestion.mode === "seo" ? suggestion.data.meta_title || "Saran SEO" : suggestion.data.title}</strong>}
                <p>{suggestion.mode === "seo" ? suggestion.data.meta_description : suggestion.data.excerpt}</p>
                <div className="flex flex-wrap gap-x-2">
                  {suggestion.mode !== "seo" && <Button type="button" size="sm" variant="outline"
                    onClick={() => setPreview("suggestion")}>{suggestion.mode === "revision" ? "Bandingkan" : "Lihat hasil"}</Button>}
                  <Button type="button" size="sm" variant={suggestion.mode === "revision" ? "default" : "outline"} disabled={saving} onClick={applySuggestion}>
                    {suggestion.mode === "seo" ? "Terapkan SEO" : suggestion.mode === "revision" ? "Terapkan" : html ? "Ganti naskah" : "Masukkan ke editor"}
                  </Button>
                </div>
              </> : <p>Saran AI akan muncul di sini untuk ditinjau.</p>}
            </div>
            {aiStatus && <p role="status" className="compose-description">{aiStatus}</p>}
          </div>
          <p className="compose-description">AI tidak mengubah naskah tanpa persetujuan Anda.</p>
        </aside>
      </Tabs.Content>
      <Tabs.Content value="details" className="compose-grid compose-details-grid">
        <div className="compose-column">
          <section className="compose-panel compose-field-panel">
            <h2>Detail artikel</h2>
            <p className="compose-description">Informasi yang tampil di laman artikel dan daftar blog.</p>
            <fieldset className="compose-fields" disabled={saving}>
              <label>Slug<Input value={fields.slug} placeholder={blogSlug(fields.title) || "judul-artikel"} maxLength={191}
                onChange={(e) => field("slug", e.target.value)} /></label>
              <div className="compose-field-pair">
                <label>Penulis<Input value={fields.author_name} maxLength={255} onChange={(e) => field("author_name", e.target.value)} /></label>
                <label>Tag<Input value={fields.tags.replace(/\n/g, ", ")} placeholder="Pisahkan dengan koma" onChange={(e) => field("tags", e.target.value)} /></label>
              </div>
              <label>Brief AI<Textarea value={notes.draft} maxLength={50000} rows={3}
                onChange={(e) => setNotes({ ...notes, draft: e.target.value })} /></label>
            </fieldset>
          </section>
          <section className="compose-panel compose-field-panel">
            <h2>Cover artikel</h2>
            <p className="compose-description">Unggah gambar atau gunakan URL gambar yang sudah tersedia.</p>
            <fieldset className="compose-fields compose-field-pair" disabled={saving}>
              <label>Unggah gambar<Input ref={coverInput} type="file" accept={mediaPolicy.blog.extensions.map((ext) => "." + ext).join(",")}
                onChange={(e) => setCover(e.target.files?.[0])} /></label>
              <label>URL cover<Input type="url" value={fields.coverUrl} placeholder="https://…" maxLength={2048}
                onChange={(e) => field("coverUrl", e.target.value)} /></label>
              {cover && <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                <span className="compose-description">{cover.name}</span>
                <Button variant="outline" size="sm" type="button" onClick={() => {
                  if (coverInput.current) coverInput.current.value = "";
                  setCover(undefined);
                }}>Hapus file</Button>
              </div>}
              {publication.image && !cover && <p className="compose-description sm:col-span-2">
                Cover saat ini <span className="wrap-anywhere">{publication.image}</span>
              </p>}
            </fieldset>
          </section>
        </div>
        <div className="compose-column">
          <section className="compose-panel compose-field-panel">
            <h2>Publikasi</h2>
            <p className="compose-description">Atur visibilitas artikel.</p>
            <div className="compose-fields">
              {editing ? <label>Status<select value={nextStatus} disabled={saving}
                onChange={(e) => { setNextStatus(e.target.value as PublicationStatus); setSaveNotice(""); }}>
                {Object.entries(publicationLabels).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select></label> : <p>Status <Badge className="compose-badge" variant="secondary">Draf</Badge></p>}
              {editing && nextStatus !== publication.status && <p className="compose-description">
                {nextStatus === "published" ? "Artikel akan tampil ke publik saat diterbitkan." : "Artikel akan disembunyikan saat perubahan disimpan."}
              </p>}
              <label>Tanggal publikasi (UTC)<Input type="datetime-local" value={fields.publishedAt} disabled={saving}
                onChange={(e) => field("publishedAt", e.target.value)} /></label>
              <p className="compose-description">Tanggal ini tampil pada artikel yang sudah terbit. Ubah status untuk mengatur visibilitas.</p>
              <label className="compose-check flex items-center gap-2"><input type="checkbox" checked={fields.featured} disabled={saving}
                onChange={(e) => field("featured", e.target.checked)} />Tampilkan sebagai artikel sorotan</label>
            </div>
          </section>
          <section className="compose-panel compose-field-panel">
            <h2>Ringkasan SEO</h2>
            <p className="compose-description">Pengaturan lengkap tersedia di tab SEO.</p>
            <dl className="compose-seo-summary">
              <div><dt>Meta title</dt><dd>{fields.meta_title || "Belum diisi"}</dd></div>
              <div><dt>Meta description</dt><dd>{fields.meta_description || "Belum diisi"}</dd></div>
              <div><dt>Keyword</dt><dd>{editorLines(fields.keywords, true).join(", ") || "Belum diisi"}</dd></div>
            </dl>
          </section>
        </div>
      </Tabs.Content>
      <Tabs.Content value="seo" className="compose-grid">
        <section className="compose-panel compose-field-panel">
          <h2>Metadata SEO</h2>
          <fieldset className="compose-fields" disabled={saving}>
            <label>Meta title<Input value={fields.meta_title} maxLength={500} onChange={(e) => field("meta_title", e.target.value)} /></label>
            <label>Meta description<Textarea value={fields.meta_description} rows={4} maxLength={5000}
              onChange={(e) => field("meta_description", e.target.value)} /></label>
            <label>Keyword<Textarea value={fields.keywords} rows={3} placeholder="Pisahkan dengan koma atau baris baru"
              onChange={(e) => field("keywords", e.target.value)} /></label>
          </fieldset>
        </section>
        <section className="compose-panel compose-field-panel">
          <h2>Pratinjau metadata</h2>
          <p className="compose-preview-title">{fields.meta_title || fields.title || "Judul artikel"}</p>
          <p className="compose-description">{fields.meta_description || fields.excerpt || "Deskripsi artikel akan tampil di sini."}</p>
        </section>
      </Tabs.Content>
    </Tabs.Root>
    <Dialog open={preview !== null} onOpenChange={(open) => { if (!open) setPreview(null); }}>
      <DialogContent className={comparing ? "max-h-[85dvh] overflow-y-auto sm:max-w-4xl" : "max-h-[85dvh] overflow-y-auto sm:max-w-3xl"}>
        <DialogHeader>
          <DialogTitle className="text-2xl">{comparing ? "Bandingkan revisi" : previewArticle.title || "Pratinjau artikel"}</DialogTitle>
          <DialogDescription>{comparing ? "Tinjau saran sebelum menerapkannya." : previewArticle.excerpt || "Pratinjau draf"}</DialogDescription>
        </DialogHeader>
        {comparing ? <div className="grid gap-5 sm:grid-cols-2">
          <section className="min-w-0"><h3 className="mb-2 font-semibold">Naskah awal</h3><ArticlePreview html={suggestion?.source ?? ""} /></section>
          <section className="min-w-0"><h3 className="mb-2 font-semibold">Saran revisi</h3><ArticlePreview html={previewHtml} /></section>
        </div> : <ArticlePreview html={previewHtml} />}
      </DialogContent>
    </Dialog>
  </div>;
}

