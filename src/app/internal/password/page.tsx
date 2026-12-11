import { Check, LockKeyhole, ShieldCheck } from "lucide-react";
import { adminPage } from "../../../auth/admin";
import { PasswordForm } from "./password-form";

export const metadata = { title: "Ganti password" };

const tips = [
  "Gunakan password unik untuk setiap akun.",
  "Pilih frasa sandi yang panjang dan sulit ditebak.",
  "Simpan password di pengelola kata sandi.",
];

export default async function PasswordPage() {
  await adminPage();
  return <div className="password-settings">
    <header className="settings-heading">
      <p className="settings-section">Keamanan akun</p>
      <h1>Ganti password</h1>
      <p>Perbarui password yang Anda gunakan untuk masuk ke Upsense CMS.</p>
    </header>
    <div className="password-settings-grid">
      <section className="compose-panel password-card" aria-labelledby="password-account-title">
        <div className="password-card-head">
          <span className="ai-model-icon"><LockKeyhole aria-hidden="true" /></span>
          <div><h2 id="password-account-title">Password akun</h2>
            <p>Masukkan password saat ini untuk mengonfirmasi perubahan.</p>
          </div>
        </div>
        <PasswordForm />
      </section>
      <aside className="password-tips" aria-labelledby="password-tips-title">
        <h2 id="password-tips-title"><ShieldCheck aria-hidden="true" />Tips memilih password</h2>
        <ul>{tips.map((tip) => <li key={tip}><Check aria-hidden="true" />{tip}</li>)}</ul>
      </aside>
    </div>
  </div>;
}
