import { api, bool } from "@/lib/api-v1";
import { getBrand } from "@/lib/marca";
import { listarTareasApi } from "@/lib/tareas";
import { ErrorServicio } from "@/lib/servicios/comun";

/** Últimos trabajos en segundo plano. Filtros: ?marca=slug, ?estado=corriendo|lista|fallida, ?mias=1, ?limite=50. */
export async function GET(req: Request) {
  return api("leer", async (a) => {
    const q = new URL(req.url).searchParams;
    const slug = q.get("marca");
    const b = slug ? await getBrand(slug) : undefined;
    if (slug && !b) throw new ErrorServicio("Marca no encontrada.", 404);
    const estado = q.get("estado") ?? undefined;
    if (estado && !["corriendo", "lista", "fallida"].includes(estado)) throw new ErrorServicio("estado: corriendo, lista o fallida.");
    return { tareas: await listarTareasApi({ brandId: b?.id, estado, usuarioId: bool(q.get("mias")) ? a.id : undefined, limite: Number(q.get("limite")) || 50 }) };
  });
}
