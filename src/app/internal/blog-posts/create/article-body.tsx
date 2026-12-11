"use client";

import { useState, type FormEvent } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import {
  Bold, CodeXml, ImagePlus, Italic, Link2, List, ListOrdered, Maximize2, Minimize2, Quote, Redo2, Underline, Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export const articleExtensions = [
  StarterKit.configure({ link: { openOnClick: false }, heading: { levels: [2, 3, 4] } }),
  Image,
  TableKit,
];

export function ArticlePreview({ html }: { html: string }) {
  const editor = useEditor({ extensions: articleExtensions, content: html, editable: false, immediatelyRender: false });
  return html.trim() ? <EditorContent editor={editor} className="article-prose" />
    : <p className="text-muted-foreground">Isi artikel masih kosong.</p>;
}

export function ArticleBody({ editor, html, onHtmlChange, locked }: {
  editor: Editor | null; html: string; onHtmlChange: (value: string) => void; locked: boolean;
}) {
  const [sourceMode, setSourceMode] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [asset, setAsset] = useState<"link" | "image" | null>(null);
  const [assetError, setAssetError] = useState("");
  const state = useEditorState({
    editor,
    selector: ({ editor }) => editor ? {
      heading: [2, 3, 4].find((level) => editor.isActive("heading", { level })) ?? 0,
      bold: editor.isActive("bold"), italic: editor.isActive("italic"), underline: editor.isActive("underline"),
      list: editor.isActive("bulletList"), ordered: editor.isActive("orderedList"),
      quote: editor.isActive("blockquote"), link: editor.isActive("link"),
      undo: editor.can().undo(), redo: editor.can().redo(),
    } : null,
  });

  const format = [
    { label: "Urungkan", Icon: Undo2, run: () => editor?.chain().focus().undo().run(), disabled: !state?.undo },
    { label: "Ulangi", Icon: Redo2, run: () => editor?.chain().focus().redo().run(), disabled: !state?.redo },
    { label: "Tebal", Icon: Bold, run: () => editor?.chain().focus().toggleBold().run(), pressed: state?.bold },
    { label: "Miring", Icon: Italic, run: () => editor?.chain().focus().toggleItalic().run(), pressed: state?.italic },
    { label: "Garis bawah", Icon: Underline, run: () => editor?.chain().focus().toggleUnderline().run(), pressed: state?.underline },
    { label: "Daftar berpoin", Icon: List, run: () => editor?.chain().focus().toggleBulletList().run(), pressed: state?.list },
    { label: "Daftar bernomor", Icon: ListOrdered, run: () => editor?.chain().focus().toggleOrderedList().run(), pressed: state?.ordered },
    { label: "Kutipan", Icon: Quote, run: () => editor?.chain().focus().toggleBlockquote().run(), pressed: state?.quote },
    { label: "Tautan", Icon: Link2, run: () => { setAssetError(""); setAsset("link"); }, pressed: state?.link },
    { label: "Sisipkan gambar", Icon: ImagePlus, run: () => { setAssetError(""); setAsset("image"); } },
  ];

  function insertAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const value = String(values.get("url") ?? "").trim();
    const url = URL.parse(value);
    if (!url || !["https:", "http:"].includes(url.protocol)) {
      setAssetError("Gunakan URL yang diawali https:// atau http://.");
      return;
    }
    if (asset === "link") {
      const chain = editor?.chain().focus().extendMarkRange("link");
      if (editor?.state.selection.empty && !editor.isActive("link")) {
        chain?.insertContent({ type: "text", text: value, marks: [{ type: "link", attrs: { href: value } }] });
      }
      else chain?.setLink({ href: value });
      chain?.run();
    } else {
      editor?.chain().focus().setImage({ src: value, alt: String(values.get("alt") ?? "") }).run();
    }
    setAsset(null);
  }

  const template = sourceMode ? document.createElement("template") : null;
  if (template) template.innerHTML = html.replace(/<\/(?:p|li|h[1-6]|tr|blockquote|div)>|<br\s*\/?>/gi, " ");
  const rawText = template?.content.textContent ?? "";
  const text = sourceMode ? rawText : editor?.getText({ blockSeparator: " " }) ?? rawText;
  const words = text.trim().split(/\s+/).filter(Boolean).length;

  return <section className="compose-panel compose-editor" aria-labelledby="article-body-title">
    <div className="compose-editor-head">
      <h2 id="article-body-title">Isi artikel</h2>
      <div className="compose-modes" aria-label="Mode editor">
        <Button type="button" size="sm" variant="ghost" aria-pressed={!sourceMode}
          onClick={() => { if (sourceMode) editor?.commands.setContent(html, { emitUpdate: false }); setSourceMode(false); }}>
          Visual
        </Button>
        <Button type="button" size="sm" variant="ghost" aria-pressed={sourceMode} onClick={() => setSourceMode(true)}>
          <CodeXml aria-hidden="true" />HTML
        </Button>
      </div>
    </div>
    <div className="compose-toolbar" role="group" aria-label="Pemformatan artikel">
      {format.slice(0, 2).map(({ label, Icon, run, disabled }) => <Button key={label} type="button" variant="ghost"
        size="icon-sm" aria-label={label} title={label} disabled={locked || sourceMode || !editor || disabled}
        onMouseDown={(event) => event.preventDefault()} onClick={run}><Icon aria-hidden="true" /></Button>)}
      <label className="compose-format-select">
        <span className="sr-only">Jenis paragraf</span>
        <select value={state?.heading ?? 0} disabled={locked || sourceMode || !editor} onChange={(event) => {
          const level = Number(event.target.value);
          if (level === 2 || level === 3 || level === 4) editor?.chain().focus().setHeading({ level }).run();
          else editor?.chain().focus().setParagraph().run();
        }}>
          <option value={0}>Paragraf</option><option value={2}>Heading 2</option>
          <option value={3}>Heading 3</option><option value={4}>Heading 4</option>
        </select>
      </label>
      {format.slice(2).map(({ label, Icon, run, pressed }) => <Button key={label} type="button" variant="ghost"
        size="icon-sm" aria-label={label} aria-pressed={pressed} title={label} disabled={locked || sourceMode || !editor}
        onMouseDown={(event) => event.preventDefault()} onClick={run}><Icon aria-hidden="true" /></Button>)}
      <Button type="button" variant="ghost" size="icon-sm" aria-label={expanded ? "Perkecil editor" : "Perbesar editor"}
        title={expanded ? "Perkecil editor" : "Perbesar editor"} aria-pressed={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
      </Button>
    </div>
    <div className="compose-writing" data-expanded={expanded}>
      {sourceMode ? <Textarea aria-label="Isi artikel dalam HTML" value={html} readOnly={locked}
        onChange={(event) => onHtmlChange(event.target.value)} placeholder="<p>Mulai menulis artikel Anda…</p>" />
        : <>
          {(editor?.isEmpty ?? !html.trim()) && <div className="compose-writing-placeholder" aria-hidden="true">
            <p>Mulai menulis artikel Anda…</p>
            <span>Gunakan toolbar untuk menambahkan heading, daftar, tautan, atau gambar.</span>
          </div>}
          <EditorContent className="article-prose" editor={editor} />
        </>}
    </div>
    <footer className="compose-editor-foot">
      <span>{words.toLocaleString("id-ID")} kata{words ? ` · ±${Math.ceil(words / 200)} menit baca` : ""}</span>
      <span>Ctrl + S untuk menyimpan</span>
    </footer>
    <Dialog open={asset !== null} onOpenChange={(open) => { if (!open) setAsset(null); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{asset === "link" ? "Sisipkan tautan" : "Sisipkan gambar"}</DialogTitle>
          <DialogDescription>{asset === "link" ? "Masukkan URL tujuan tautan." : "Masukkan URL gambar yang dapat dibuka pembaca."}</DialogDescription>
        </DialogHeader>
        <form className="admin-form" onSubmit={insertAsset}>
          <label>URL<Input name="url" type="url" required defaultValue={asset === "link" ? editor?.getAttributes("link").href : ""} /></label>
          {asset === "image" && <label>Teks alternatif<Input name="alt" /></label>}
          {assetError && <p className="form-error" role="alert">{assetError}</p>}
          <DialogFooter>
            {asset === "link" && state?.link && <Button variant="outline" type="button" onClick={() => {
              editor?.chain().focus().extendMarkRange("link").unsetLink().run();
              setAsset(null);
            }}>Hapus tautan</Button>}
            <Button type="submit">Sisipkan</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </section>;
}
