import { Badge } from "@/components/ui/badge";

const labels: Record<string, string> = { draft: "Draft", published: "Tayang", archived: "Diarsipkan" };

export function ContentStatus({ status, activeFlag = false }: { status: string; activeFlag?: boolean }) {
  const active = status === "published";
  return <Badge variant="secondary" className={active ? "bg-accent text-accent-foreground" : "text-muted-foreground"}>
    {activeFlag ? active ? "Aktif" : "Nonaktif" : labels[status] ?? status}
  </Badge>;
}
