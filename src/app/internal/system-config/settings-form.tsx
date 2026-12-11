"use client";

import { ArrowLeft, CircleCheck, CircleHelp, Cpu, Info, KeyRound, Link2, Pencil, Plug, Plus, Save, Trash2, type LucideIcon } from "lucide-react";
import { useRef, useState, type ComponentProps, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Entry = { id: number; name: string; baseUrl: string };
type Feedback = { ok: boolean; message: string };
const api = "/api/admin/ai";
const defaultBase = "https://api.openai.com/v1";

function ModelField({ id, label, hint, icon: Icon, ...props }: ComponentProps<typeof Input> & {
  id: string; label: string; hint: string; icon: LucideIcon;
}) {
  return <div className="ai-model-field">
    <label htmlFor={id}>{label}</label>
    <div>
      <Icon aria-hidden="true" />
      <Input id={id} aria-describedby={id + "-hint"} {...props} />
    </div>
    <p id={id + "-hint"}>{hint}</p>
  </div>;
}

export function AiSettings({ entries }: { entries: Entry[] }) {
  const [items, setItems] = useState(entries);
  const [selected, select] = useState<Entry | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [connection, setConnection] = useState<Feedback>();
  const [checks, setChecks] = useState<Record<number, boolean | undefined>>({});
  const [busy, setBusy] = useState<"save" | "test" | "delete" | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const formHeading = useRef<HTMLHeadingElement>(null);
  const editing = selected !== null;
  const FormIcon = editing ? Pencil : Plus;

  function choose(config: Entry | null) {
    select(config);
    setMessage("");
    setError("");
    setConnection(undefined);
    requestAnimationFrame(() => formHeading.current?.focus({ preventScroll: false }));
  }

  function input(form: HTMLFormElement) {
    const values = new FormData(form);
    return {
      id: selected?.id,
      name: String(values.get("name") ?? "").trim(),
      baseUrl: String(values.get("baseUrl") ?? "").trim(),
      apiKey: String(values.get("apiKey") ?? "").trim(),
    };
  }

  async function testConnection() {
    const form = formRef.current;
    if (!form?.reportValidity() || busy) return;
    const values = input(form);
    setBusy("test");
    setConnection(undefined);
    setMessage("");
    setError("");
    try {
      const response = await fetch(api, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values),
      });
      const result: Feedback = { ok: response.ok, message: (await response.json()).message };
      setConnection(result);
      if (selected && !values.apiKey && values.name === selected.name &&
        values.baseUrl.replace(/\/+$/, "") === selected.baseUrl) {
        setChecks((current) => ({ ...current, [selected.id]: result.ok }));
      }
    } catch {
      setConnection({ ok: false, message: "Uji koneksi gagal. Coba lagi." });
    } finally {
      setBusy(null);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = input(form);
    if (!editing && items.some((item) => item.name === values.name)) {
      setError("Nama model sudah digunakan. Pilih Ubah pada model tersebut.");
      return;
    }
    setBusy("save");
    setMessage("");
    setError("");
    try {
      const response = await fetch(api, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...values, createOnly: !editing }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      const entry: Entry = result.data;
      const changed = !selected || !!values.apiKey || entry.name !== selected.name || entry.baseUrl !== selected.baseUrl;
      setChecks((current) => ({ ...current, [entry.id]: connection?.ok ?? (changed ? undefined : current[entry.id]) }));
      setItems((current) => [...current.filter((item) => item.id !== entry.id), entry]
        .sort((a, b) => a.name.localeCompare(b.name)));
      form.reset();
      if (editing) select(entry);
      setConnection(undefined);
      setMessage(editing ? "Perubahan disimpan." : "Model ditambahkan.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Model gagal disimpan.");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!selected || busy || !window.confirm("Hapus model " + selected.name + "?")) return;
    setBusy("delete");
    setMessage("");
    setError("");
    try {
      const response = await fetch(api, {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: selected.id }),
      });
      if (!response.ok) throw new Error((await response.json()).message);
      setItems((current) => current.filter((item) => item.id !== selected.id));
      choose(null);
      setMessage("Model dihapus.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Model gagal dihapus.");
    } finally {
      setBusy(null);
    }
  }

  return <div className="ai-settings-grid">
    <section className="compose-panel ai-model-list" aria-labelledby="ai-model-list-title">
      <div className="ai-model-list-head">
        <div><h2 id="ai-model-list-title">Model tersimpan</h2><Badge className="compose-badge" variant="secondary">{items.length}</Badge></div>
        <p>Pilih model untuk memperbarui konfigurasi koneksinya.</p>
      </div>
      {items.length ? <ul>
        {items.map((item) => {
          const active = selected?.id === item.id;
          const verified = checks[item.id];
          return <li key={item.id} className="ai-model-row" data-selected={active}>
            <span className="ai-model-icon" aria-hidden="true"><Cpu /></span>
            <div className="ai-model-ident"><strong>{item.name}</strong><span>{new URL(item.baseUrl).host}</span></div>
            <span className="ai-model-status" data-check={verified === undefined ? "untested" : verified ? "ok" : "failed"}>
              {verified ? <CircleCheck aria-hidden="true" /> : <CircleHelp aria-hidden="true" />}
              {verified === undefined ? "Belum diuji" : verified ? "Terhubung" : "Uji gagal"}
            </span>
            <Button type="button" variant="outline" disabled={busy !== null} aria-pressed={active} onClick={() => choose(item)}>
              <Pencil aria-hidden="true" />{active ? "Sedang diubah" : "Ubah"}
            </Button>
          </li>;
        })}
      </ul> : <p className="ai-model-empty">Belum ada model. Tambahkan model melalui formulir.</p>}
      <p className="ai-model-list-foot"><Info aria-hidden="true" />Model tersimpan dapat dipilih dari panel AI Workspace.</p>
    </section>
    <section className="compose-panel ai-model-editor" aria-labelledby="ai-model-editor-title">
      <div className="ai-model-editor-head">
        <h2 id="ai-model-editor-title" ref={formHeading} tabIndex={-1}><FormIcon aria-hidden="true" />{editing ? "Ubah model" : "Tambah model"}</h2>
        <p>{editing ? "Perbarui detail koneksi atau ganti kredensial model." : "Isi detail koneksi dari penyedia model Anda."}</p>
      </div>
      <form ref={formRef} key={selected ? selected.id + ":" + selected.name + ":" + selected.baseUrl : "new"}
        className="ai-model-form" onSubmit={save} onInput={() => {
          if (connection) setConnection(undefined);
          if (message) setMessage("");
          if (error) setError("");
        }}>
        <fieldset disabled={busy !== null}>
          <ModelField label="Nama model" id="ai-model-name" name="name" icon={Cpu} required maxLength={255}
            defaultValue={selected?.name} placeholder="Contoh: gpt-4.1-mini" hint="Gunakan ID model sesuai dokumentasi penyedia." />
          <ModelField label="Base URL" id="ai-model-url" name="baseUrl" icon={Link2} type="url" required maxLength={255}
            defaultValue={selected?.baseUrl ?? defaultBase} hint="Sertakan versi API jika diwajibkan penyedia, misalnya /v1." />
          <ModelField label="API key" id="ai-model-key" name="apiKey" icon={KeyRound} type="password" autoComplete="new-password"
            placeholder={editing ? "••••••••••••  Kunci tersimpan" : "Masukkan API key"} maxLength={4096} required={!editing}
            hint={editing ? "Kosongkan untuk memakai kunci yang tersimpan." : "Gunakan kunci API dari penyedia model."} />
          <div className="ai-model-actions">
            <Button type="button" variant="outline" onClick={() => void testConnection()}>
              <Plug aria-hidden="true" />{busy === "test" ? "Menguji…" : "Uji koneksi"}
            </Button>
            <Button type="submit"><Save aria-hidden="true" />
              {busy === "save" ? "Menyimpan…" : editing ? "Simpan perubahan" : "Simpan model"}
            </Button>
          </div>
        </fieldset>
        <div className="ai-connection-message" aria-live="polite">
          {connection ? <p className={connection.ok ? "form-success" : "form-error"}>{connection.message}</p>
            : <p>{busy === "test" ? "Menghubungi provider…" : "Uji koneksi untuk memeriksa konfigurasi sebelum menyimpan."}</p>}
        </div>
        {message && <p role="status" className="form-success">{message}</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
      </form>
      {editing && <div className="ai-model-actions ai-model-footer">
        <Button type="button" variant="outline" disabled={busy !== null} onClick={() => choose(null)}>
          <ArrowLeft aria-hidden="true" />Batal
        </Button>
        <Button type="button" variant="ghost" className="text-destructive" disabled={busy !== null} onClick={() => void remove()}>
          <Trash2 aria-hidden="true" />{busy === "delete" ? "Menghapus…" : "Hapus model"}
        </Button>
      </div>}
    </section>
  </div>;
}

