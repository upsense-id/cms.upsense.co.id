import { forbidden } from "next/navigation";
import { adminPage } from "../../../auth/admin";
import { mediaPolicy, type MediaKind } from "../../../media/policy";
import { mediaRecords } from "../../../media/server";
import { MediaForm } from "./media-form";

export const metadata = { title: "Gambar konten" };

export default async function MediaPage() {
  const { user, access } = await adminPage();
  const kinds = (Object.keys(mediaPolicy) as MediaKind[])
    .filter((kind) => access.hasPermission(mediaPolicy[kind].permission));
  if (!kinds.length) forbidden();
  const groups = await mediaRecords(kinds);
  return <div className="page-stack">
    <div><h1>Gambar konten</h1><p className="page-description">Ganti gambar yang terpasang pada konten.</p></div>
    <div className="admin-grid">
      {groups.map(({ kind, records }) => <MediaForm key={kind} kind={kind} records={records} owner={user.id} />)}
    </div>
  </div>;
}
