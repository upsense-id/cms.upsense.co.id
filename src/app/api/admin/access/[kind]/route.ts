import { eq } from "drizzle-orm";
import { accessForms, accessId, accessSections, isAccessSection } from "../../../../../auth/access-admin";
import { adminJson, adminRequest } from "../../../../../auth/admin";
import { InvalidMenuParent, saveMenu, savePermission, saveRole } from "../../../../../db/access-admin";
import { menus, permissions, roles } from "../../../../../db/access-schema";
import { database } from "../../../../../db/client";

type Context = { params: Promise<{ kind: string }> };

async function write(request: Request, { params }: Context) {
  const { kind } = await params;
  if (!isAccessSection(kind)) return adminJson({ message: "Tidak ditemukan." }, 404);
  const actor = await adminRequest(request, accessSections[kind].permission);
  if (actor instanceof Response) return actor;

  const { searchParams } = new URL(request.url);
  const id = request.method === "POST" ? null : Number(searchParams.get("id"));
  if (id !== null && !accessId.safeParse(id).success) return adminJson({ message: "ID tidak valid." }, 422);

  try {
    if (request.method === "DELETE" && id !== null) {
      const table = { roles, permissions, menus }[kind];
      const [removed] = await database().delete(table).where(eq(table.id, id));
      return removed.affectedRows ? adminJson({ id }) : adminJson({ message: "Data tidak ditemukan." }, 404);
    }
    const body: unknown = await request.json().catch(() => null);
    const save = async () => {
      switch (kind) {
        case "roles": return saveRole(accessForms.roles.parse(body), id);
        case "permissions": return savePermission(accessForms.permissions.parse(body), id);
        case "menus": return saveMenu(accessForms.menus.parse(body), id);
      }
    };
    const row = await save();
    return row ? adminJson({ id: row.id }, id === null ? 201 : 200) : adminJson({ message: "Data tidak ditemukan." }, 404);
  } catch (error) {
    if (error instanceof InvalidMenuParent) return adminJson({ message: "Menu induk tidak valid atau membentuk siklus." }, 422);
    if (error instanceof Error && error.name === "ZodError") {
      return adminJson({ message: "Periksa kolom dan tujuan menu yang diisi." }, 422);
    }
    const cause = error instanceof Error ? error.cause : undefined;
    const code = cause && typeof cause === "object" && "code" in cause ? cause.code : null;
    if (code === "ER_DUP_ENTRY") return adminJson({ message: "Nama atau slug sudah digunakan." }, 409);
    if (code === "ER_NO_REFERENCED_ROW_2") return adminJson({ message: "Relasi yang dipilih sudah tidak tersedia." }, 422);
    throw error;
  }
}

export { write as POST, write as PATCH, write as DELETE };
