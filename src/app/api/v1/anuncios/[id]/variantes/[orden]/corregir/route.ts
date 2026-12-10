import { api, conTarea, cuerpo, idDe, numero } from "@/lib/api-v1";
import { validar } from "@/lib/servicios/comun";
import { adYMarca, corregirVarianteAd } from "@/lib/servicios/anuncios";
import { Comentario } from "@/lib/servicios/esquemas";

/** Claude rehace la variante con tu comentario (las demás no cambian) y la vuelve a revisar. 202 con la tarea. */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/anuncios/[id]/variantes/[orden]/corregir">) {
  return api(
    "escribir",
    async (a) => {
      const { ad, b } = await adYMarca(await idDe(ctx.params));
      const orden = numero((await ctx.params).orden);
      const tarea = await corregirVarianteAd(a, b, ad.id, orden, validar(Comentario, await cuerpo(req)).comentario);
      return conTarea(tarea, { anuncio: ad.id, variante: orden });
    },
    202,
  );
}
