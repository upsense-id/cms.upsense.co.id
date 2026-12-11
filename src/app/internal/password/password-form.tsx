"use client";

import { Check, CircleAlert, Eye, EyeOff } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const fields = [
  { name: "current_password", label: "Password saat ini", placeholder: "Masukkan password saat ini", autocomplete: "current-password" },
  { name: "password", label: "Password baru", placeholder: "Masukkan password baru", autocomplete: "new-password" },
  { name: "password_confirmation", label: "Konfirmasi password baru", placeholder: "Masukkan ulang password baru", autocomplete: "new-password" },
] as const;
type PasswordField = (typeof fields)[number];
type FieldName = PasswordField["name"];
type FieldErrors = Partial<Record<FieldName, string[]>>;
const mismatchMessage = "Konfirmasi harus sama dengan password baru.";

function PasswordInput({ field, error }: { field: PasswordField; error?: string }) {
  const [visible, show] = useState(false);
  const { name, label, placeholder, autocomplete } = field;
  return <div className="password-input">
    <label htmlFor={name}>{label}</label>
    <div className="password-field">
      <Input id={name} name={name} required minLength={name === "current_password" ? undefined : 8}
        type={visible ? "text" : "password"} placeholder={placeholder} autoComplete={autocomplete}
        aria-invalid={error ? true : undefined} aria-describedby={error ? name + "-error" : undefined} />
      <Button type="button" size="icon" variant="ghost"
        aria-label={(visible ? "Sembunyikan " : "Tampilkan ") + label.toLowerCase()}
        onClick={() => show(!visible)}>
        {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
      </Button>
    </div>
    {error && <p className="password-input-error" id={name + "-error"} role="alert"><CircleAlert aria-hidden="true" />{error}</p>}
  </div>;
}

export function PasswordForm() {
  const [pending, setPending] = useState(false);
  const [mismatch, setMismatch] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [revision, setRevision] = useState(0);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();

  function updateValidation(event: FormEvent<HTMLFormElement>) {
    const name = (event.target as HTMLInputElement).name;
    if (name === "password" || name === "password_confirmation") {
      const values = new FormData(event.currentTarget);
      const password = values.get("password");
      const confirmation = values.get("password_confirmation");
      setMismatch(Boolean(password && confirmation && password !== confirmation));
    }
    setErrors((current) => ({
      ...current,
      [name]: undefined,
      ...(name === "password" ? { password_confirmation: undefined } : {}),
    }));
    if (feedback) setFeedback(undefined);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    if (values.get("password") !== values.get("password_confirmation")) {
      setMismatch(true);
      return;
    }
    setPending(true);
    setFeedback(undefined);
    setErrors({});
    try {
      const response = await fetch("/api/admin/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(values)),
      });
      const result: { message: string; errors?: FieldErrors } = await response.json();
      const field = fields.find(({ name }) => result.errors?.[name]?.length);
      if (!response.ok && field && result.errors) {
        setErrors(result.errors);
        requestAnimationFrame(() => {
          const target = form.elements.namedItem(field.name);
          if (target instanceof HTMLInputElement) target.focus();
        });
        return;
      }
      setFeedback({ text: result.message, error: !response.ok });
      if (response.ok) {
        form.reset();
        setMismatch(false);
        setRevision((current) => current + 1);
      }
    } catch {
      setFeedback({ text: "Password gagal diubah. Coba lagi.", error: true });
    } finally {
      setPending(false);
    }
  }

  return <form method="post" action="/api/admin/password" onInput={updateValidation} onSubmit={save} aria-busy={pending}>
    <fieldset className="password-card-fields" disabled={pending}>
      {fields.map((field) => <PasswordInput key={field.name + revision} field={field}
        error={field.name === "password_confirmation" && mismatch ? mismatchMessage : errors[field.name]?.[0]} />)}
      {feedback && <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "form-error" : "form-success"}>
        {feedback.text}
      </p>}
    </fieldset>
    <div className="password-card-actions">
      <Button type="submit" disabled={pending || mismatch}>
        <Check aria-hidden="true" />{pending ? "Menyimpan…" : "Simpan password"}
      </Button>
    </div>
  </form>;
}

