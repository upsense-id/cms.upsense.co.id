"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { ContentKind } from "../../../content/kinds";

export function PublicationControls({ kind, id, title, status, updatedAt }: {
  kind: ContentKind; id: string; title: string; status: string; updatedAt: string | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function send(method: "PATCH" | "DELETE", next?: string) {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/admin/content/" + kind, {
        method, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, updated_at: updatedAt, status: next }),
      });
      if (!response.ok) throw new Error((await response.json()).message);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Perubahan gagal.");
    } finally {
      setPending(false);
    }
  }

  return <div>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" disabled={pending} aria-label={`Tindakan untuk ${title}`}>
        <Ellipsis aria-hidden="true" />
      </Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
      {kind !== "category" && (status === "published"
        ? <DropdownMenuItem onSelect={() => void send("PATCH", "draft")}>
            {kind === "service" ? "Nonaktifkan" : "Tarik ke draft"}
          </DropdownMenuItem>
        : <DropdownMenuItem onSelect={() => void send("PATCH", "published")}>
            {kind === "service" ? "Aktifkan" : "Terbitkan"}
          </DropdownMenuItem>)}
      {(kind === "blog" || kind === "caseStudy") && status !== "archived" &&
        <DropdownMenuItem onSelect={() => void send("PATCH", "archived")}>Arsipkan</DropdownMenuItem>}
      {kind !== "category" && <DropdownMenuSeparator />}
      <DropdownMenuItem className="text-destructive" onSelect={() => {
        if (window.confirm(`Hapus “${title}”?`)) void send("DELETE");
      }}>Hapus</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}
