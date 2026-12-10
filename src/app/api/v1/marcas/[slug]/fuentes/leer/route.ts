import { api, cuerpo } from "@/lib/api-v1";
import { marcaOError, validar } from "@/lib/servicios/comun";
import { leerFuentesDe, leerGratis } from "@/lib/servicios/topics";
import { Leer } from "@/lib/servicios/esquemas";

/** Lee las fuentes de la marca. solo_gratis: sin las de X. Con fuentes de X hay que mandar confirmar_costo: true. */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/fuentes/leer">) {
  return api("escribir", async (a) => {
    const b = await marcaOError((await ctx.params).slug);
    const d = validar(Leer, await cuerpo(req));
    return d.solo_gratis ? leerGratis(a, b) : leerFuentesDe(a, b, undefined, !!d.confirmar_costo);
  });
}
