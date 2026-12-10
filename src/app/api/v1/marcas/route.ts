import { api } from "@/lib/api-v1";
import { all } from "@/lib/db";

/** Marcas, con quién la lleva. */
export async function GET() {
  return api("leer", async () => ({
    marcas: await all<{ id: number; slug: string; nombre: string; descripcion: string; sitio: string; responsable_id: number | null; responsable: string | null; creado_por_id: number | null }>(
      `SELECT b.id, b.slug, b.nombre, b.descripcion, b.sitio, b.responsable_id, u.nombre AS responsable, b.creado_por_id
       FROM brands b LEFT JOIN usuarios u ON u.id = b.responsable_id ORDER BY b.id`,
    ),
  }));
}
