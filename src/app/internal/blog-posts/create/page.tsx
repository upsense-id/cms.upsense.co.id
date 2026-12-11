import { randomUUID } from "node:crypto";
import { listAiConfigs } from "../../../../ai/config";
import { adminPage } from "../../../../auth/admin";
import { DraftEditor } from "./draft-editor";

export const metadata = { title: "Tambah artikel" };

export default async function NewBlogPage() {
  const { user, access } = await adminPage("blog.manage");
  const models = await listAiConfigs();
  return <DraftEditor owner={user.id} name={user.name} id={randomUUID()}
    models={models.map(({ id, name }) => ({ id, name }))} canConfigureAi={access.hasPermission("user.manage")} />;
}
