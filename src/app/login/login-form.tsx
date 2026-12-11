"use client";

import { Eye, EyeOff } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm() {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError("");
    setPending(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: data.get("email"),
          password: data.get("password"),
          remember: data.has("remember"),
        }),
      });
      if (response.ok) {
        window.location.assign("/internal/dashboard");
        return;
      }
      const result = await response.json();
      setError(result.errors?.email?.[0] ?? result.errors?.password?.[0] ?? result.message);
    } catch {
      setError("Gagal terhubung. Coba lagi.");
    } finally {
      setPending(false);
    }
  }

  return <form className="login-form" method="post" onSubmit={submit}>
    {error && <p role="alert" className="form-error">{error}</p>}
    <div className="grid gap-2">
      <Label htmlFor="email">Email</Label>
      <Input id="email" name="email" type="email" autoComplete="username" required />
    </div>
    <div className="grid gap-2">
      <Label htmlFor="password">Kata sandi</Label>
      <div className="password-field">
        <Input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" required />
        <Button type="button" size="icon" variant="ghost" aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
          onClick={() => setShowPassword(!showPassword)}>
          {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </Button>
      </div>
    </div>
    <label className="remember min-h-8"><input type="checkbox" name="remember" />Ingat saya</label>
    <Button type="submit" disabled={pending}>{pending ? "Memproses…" : "Masuk"}</Button>
  </form>;
}
