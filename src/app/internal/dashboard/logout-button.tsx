"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";

export function LogoutButton({ compact = false }: { compact?: boolean }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function logout() {
    setPending(true);
    setError(false);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (response.ok || response.status === 401) {
        window.location.assign("/login");
        return;
      }
      setError(true);
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  return <div className="logout">
    {error && <p role="alert" className="form-error">Gagal keluar. Coba lagi.</p>}
    <Button variant="ghost" size={compact ? "icon" : "default"} type="button" onClick={logout} disabled={pending}
      aria-label={compact ? "Keluar" : undefined} title={compact ? "Keluar" : undefined}>
      <LogOut aria-hidden="true" />{!compact && (pending ? "Memproses…" : "Keluar")}
    </Button>
  </div>;
}
