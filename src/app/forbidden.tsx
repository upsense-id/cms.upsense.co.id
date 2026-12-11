import { LockKeyhole } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { LogoutButton } from "./internal/dashboard/logout-button";

export default function ForbiddenPage() {
  return <section className="mx-auto mt-16 grid w-full max-w-md gap-4 px-4">
    <LockKeyhole className="size-6 text-muted-foreground" aria-hidden="true" />
    <h1>Akses ditolak</h1>
    <p className="text-muted-foreground">Akun ini tidak punya izin untuk membuka halaman ini.</p>
    <div className="form-actions">
      <Button asChild variant="outline"><Link href="/internal/password">Ganti password</Link></Button>
      <LogoutButton />
    </div>
  </section>;
}
