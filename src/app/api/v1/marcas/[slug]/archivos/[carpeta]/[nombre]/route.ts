import { api } from "@/lib/api-v1";
import { ErrorServicio, marcaOError } from "@/lib/servicios/comun";
import { borrarArchivo } from "@/lib/servicios/marcas";

/** Quita un logo, foto o tipografía (las referencias se quitan con DELETE /marcas/{slug}/referencias/{id}). */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/archivos/[carpeta]/[nombre]">) {
  return api("escribir", async (a) => {
    const { slug, carpeta, nombre } = await ctx.params;
    const b = await marcaOError(slug);
    if (!(await borrarArchivo(a, b, carpeta, decodeURIComponent(nombre)))) throw new ErrorServicio("Ese archivo no existe.", 404);
    return { ok: true };
  });
}
