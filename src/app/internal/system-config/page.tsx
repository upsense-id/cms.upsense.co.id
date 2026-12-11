import { listAiConfigs } from "../../../ai/config";
import { adminPage } from "../../../auth/admin";
import { AiSettings } from "./settings-form";

export const metadata = { title: "Pengaturan AI" };

export default async function SettingsPage() {
  await adminPage("user.manage");
  return <div className="ai-settings">
    <header className="settings-heading">
      <p className="settings-section">Pengaturan CMS</p>
      <h1>Pengaturan AI</h1>
      <p>Kelola model yang digunakan untuk membuat draf, merevisi tulisan, dan menyusun metadata di AI Workspace.</p>
    </header>
    <AiSettings entries={await listAiConfigs()} />
  </div>;
}
