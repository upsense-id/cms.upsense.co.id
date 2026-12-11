"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import type { AccessSection } from "../../../auth/access-admin";
import type { accessCatalog } from "../../../db/access-admin";

type Catalog = Awaited<ReturnType<typeof accessCatalog>>;
type Choice = { id: number; name: string };

function Choices({ label, name, items, selected }: { label: string; name: string; items: Choice[]; selected: number[] }) {
  if (!items.length) return null;
  return <fieldset className="access-choices"><legend>{label}</legend>
    {items.map((item) => <label key={item.id}>
      <input type="checkbox" name={name} value={item.id} defaultChecked={selected.includes(item.id)} />{item.name}
    </label>)}
  </fieldset>;
}

export function AccessForm({ section, catalog, id }: { section: AccessSection; catalog: Catalog; id?: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const role = section === "roles" ? catalog.roles.find((row) => row.id === id) : undefined;
  const permission = section === "permissions" ? catalog.permissions.find((row) => row.id === id) : undefined;
  const menu = section === "menus" ? catalog.menus.find((row) => row.id === id) : undefined;
  const initial = role ?? permission ?? menu;
  const menuChoices = catalog.menus.map(({ id, title }) => ({ id, name: title }));
  const endpoint = `/api/admin/access/${section}${id === undefined ? "" : `?id=${id}`}`;

  async function write(method: string, body?: object) {
    setBusy(true);
    setFeedback(undefined);
    try {
      const response = await fetch(endpoint, {
        method, headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!response.ok) {
        setFeedback({ text: (await response.json()).message, error: true });
        return false;
      }
      if (method === "DELETE") router.replace(`/internal/${section}`);
      else setFeedback({ text: "Perubahan disimpan." });
      router.refresh();
      return true;
    } catch {
      setFeedback({ text: "Gagal menyimpan perubahan. Coba lagi.", error: true });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const text = (key: string) => String(values.get(key) ?? "");
    const ids = (key: string) => values.getAll(key).map(Number);
    const slug = text("slug");
    const isActive = values.has("isActive");
    const name = text("name");
    const description = text("description") || null;
    const body = section === "roles" ? { slug, name, description, isActive, permissionIds: ids("permissionIds"), menuIds: ids("menuIds") }
      : section === "permissions" ? { slug, name, description, group: text("group") || null }
      : {
        slug, title: name, isActive, route: text("route") || null, url: text("url") || null, icon: text("icon") || null,
        sortOrder: Number(text("sortOrder")), roleIds: ids("roleIds"),
        parentId: Number(text("parentId")) || null, permissionId: Number(text("permissionId")) || null,
      };
    const created = await write(id === undefined ? "POST" : "PATCH", body);
    if (created && id === undefined) form.reset();
  }

  return <form className="admin-form" onSubmit={save}>
    <label>{section === "menus" ? "Judul" : "Nama"}
      <input name="name" required maxLength={255} defaultValue={role?.name ?? permission?.name ?? menu?.title} />
    </label>
    <label>Slug<input name="slug" required maxLength={255} defaultValue={initial?.slug} /></label>
    {section !== "menus" && <label>Deskripsi<textarea name="description" rows={3} defaultValue={role?.description ?? permission?.description ?? ""} /></label>}
    {section === "permissions" && <label>Grup<input name="group" maxLength={255} defaultValue={permission?.group ?? ""} /></label>}
    {section === "roles" && <>
      <Choices label="Permission" name="permissionIds" items={catalog.permissions}
        selected={catalog.permissionRoles.filter((item) => item.roleId === id).map((item) => item.permissionId)} />
      <Choices label="Menu" name="menuIds" items={menuChoices}
        selected={catalog.menuRoles.filter((item) => item.roleId === id).map((item) => item.menuId)} />
    </>}
    {section === "menus" && <>
      <label>Menu induk<select name="parentId" defaultValue={menu?.parentId ?? ""}>
        <option value="">Menu utama</option>
        {menuChoices.filter((item) => item.id !== id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label>Permission<select name="permissionId" defaultValue={menu?.permissionId ?? ""}>
        <option value="">Semua pengguna yang diizinkan oleh role menu</option>
        {catalog.permissions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label>Nama route Laravel<input name="route" maxLength={255} defaultValue={menu?.route ?? ""} /></label>
      <label>URL<input name="url" maxLength={255} defaultValue={menu?.url ?? ""} placeholder="/internal/dashboard" /></label>
      <label>Ikon<input name="icon" maxLength={255} defaultValue={menu?.icon ?? ""} /></label>
      <label>Urutan<input name="sortOrder" type="number" min={0} max={2147483647} defaultValue={menu?.sortOrder ?? 0} /></label>
      <Choices label="Batasi ke role" name="roleIds" items={catalog.roles}
        selected={catalog.menuRoles.filter((item) => item.menuId === id).map((item) => item.roleId)} />
    </>}
    {section !== "permissions" && <label className="access-check">
      <input type="checkbox" name="isActive" defaultChecked={role?.isActive ?? menu?.isActive ?? true} />Aktif
    </label>}
    <div className="form-actions">
      <Button disabled={busy}>{busy ? "Memproses…" : "Simpan"}</Button>
      {id !== undefined && <Button type="button" variant="ghost" className="text-destructive" disabled={busy}
        onClick={() => { if (window.confirm("Hapus data ini?")) void write("DELETE"); }}>Hapus</Button>}
    </div>
    {feedback && <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "form-error" : "form-success"}>{feedback.text}</p>}
  </form>;
}
