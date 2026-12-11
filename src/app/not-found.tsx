import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return <section className="mx-auto mt-16 grid w-full max-w-md gap-4 px-4">
    <h1>Halaman tidak ditemukan</h1>
    <p className="text-muted-foreground">Periksa alamat atau kembali ke CMS.</p>
    <Button asChild variant="outline" className="w-fit"><Link href="/">Kembali ke CMS</Link></Button>
  </section>;
}
