import { api, cuerpo } from "@/lib/api-v1";
import { marcaOError, validar } from "@/lib/servicios/comun";
import { descartarSemana } from "@/lib/servicios/semana";
import { ConPropuesta } from "@/lib/servicios/esquemas";

/** Descarta la propuesta abierta: borra sus posts y libera sus topics. `propuesta` (su id) evita descartar otra; con llave es obligatoria. */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/semana/descartar">) {
  return api("escribir", async (a) => {
    const b = await marcaOError((await ctx.params).slug);
    const r = await descartarSemana(a, b, validar(ConPropuesta, await cuerpo(req)).propuesta);
    return { propuesta: r.propuesta.id, posts_borrados: r.borrados };
  });
}
