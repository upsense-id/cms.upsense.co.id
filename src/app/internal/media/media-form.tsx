"use client";

import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { uploadImage } from "../../../media/client";
import { mediaPolicy, type MediaKind } from "../../../media/policy";

export function MediaForm({ kind, owner, records }: {
  kind: MediaKind; owner: string; records: { id: string; title: string; path: string }[];
}) {
  const [rows, setRows] = useState(records);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const policy = mediaPolicy[kind];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    const record = rows.find((row) => row.id === data.get("record"));
    if (!(file instanceof File) || !record) return;
    setStatus("");
    setError("");
    setBusy(true);
    try {
      const blob = await uploadImage({ kind, owner, id: record.id }, file);
      const response = await fetch("/api/admin/media", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pathname: blob.pathname, previous: record.path }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      setRows((items) => items.map((row) => row.id === record.id ? { ...row, path: result.path } : row));
      setStatus("Gambar diperbarui.");
      form.reset();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Upload gagal.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="admin-panel">
    <h2>{policy.label}</h2>
    {rows.length ? <form className="admin-form" onSubmit={submit}>
      <label>Konten<select name="record" required>{rows.map((row) =>
        <option key={row.id} value={row.id}>{row.title}</option>)}</select></label>
      <label>File gambar<input name="file" type="file" required
        accept={policy.extensions.map((extension) => "." + extension).join(",")} /></label>
      <p className="field-help">Maksimum {policy.maximumSizeInBytes / 1024 / 1024} MiB.</p>
      <Button className="w-fit" disabled={busy}>{busy ? "Mengunggah…" : "Ganti gambar"}</Button>
    </form> : <p className="field-help">Belum ada konten.</p>}
    {status && <p role="status" className="form-success">{status}</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
  </section>;
}
