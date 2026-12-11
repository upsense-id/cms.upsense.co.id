import { Shapes } from "lucide-react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { getSession } from "../../auth/access";
import { LoginForm } from "./login-form";

export const metadata = { title: "Masuk" };

export default async function LoginPage() {
  if (await getSession(await headers())) redirect("/internal/dashboard");
  return <main className="login-shell">
    <div className="login-shell-inner">
      <div className="login-brand"><span className="brand-mark"><Shapes className="size-5" aria-hidden="true" /></span>Upsense CMS</div>
      <Card>
        <CardHeader>
          <h1 id="login-title" className="text-2xl">Masuk</h1>
          <CardDescription>Gunakan akun CMS Anda.</CardDescription>
        </CardHeader>
        <CardContent><LoginForm /></CardContent>
      </Card>
    </div>
  </main>;
}
