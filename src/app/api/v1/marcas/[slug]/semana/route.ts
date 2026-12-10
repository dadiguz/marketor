import { api, conTarea, cuerpo } from "@/lib/api-v1";
import { marcaOError, validar } from "@/lib/servicios/comun";
import { propuestaAbierta } from "@/lib/propuestas";
import { proponerSemana, propuestaApi } from "@/lib/servicios/semana";
import { SemanaNueva } from "@/lib/servicios/esquemas";

/** La propuesta de semana abierta (con sus posts), o { propuesta: null }. */
export async function GET(_req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/semana">) {
  return api("leer", async () => {
    const b = await marcaOError((await ctx.params).slug);
    const pr = await propuestaAbierta(b.id);
    return { propuesta: pr ? await propuestaApi(b, pr) : null };
  });
}

/**
 * Propone una semana (`semana`: su lunes): un post por cada día vacío que toca publicar. 202 con la propuesta y la
 * tarea. Nada entra al calendario hasta aceptarla. La semana queda del responsable de la marca, o de `asignar_a`.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/semana">) {
  return api(
    "escribir",
    async (a) => {
      const b = await marcaOError((await ctx.params).slug);
      const d = validar(SemanaNueva, await cuerpo(req));
      const r = await proponerSemana(a, b, d.semana, !!d.gol, d.asignar_a);
      return conTarea(r.tarea, { propuesta: r.propuesta, dias: r.posts });
    },
    202,
  );
}
