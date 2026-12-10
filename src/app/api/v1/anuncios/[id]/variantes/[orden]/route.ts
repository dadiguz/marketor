import { api, cuerpo, idDe, numero } from "@/lib/api-v1";
import { validar } from "@/lib/servicios/comun";
import { adApi, adYMarca, editarTextosAd } from "@/lib/servicios/anuncios";
import { TextosAnuncio } from "@/lib/servicios/esquemas";
import { getAd } from "@/lib/ads";

/**
 * Cambia los textos de una variante (meta, linkedin, google; lo que no mandes se queda). Exige `version` (la de la
 * variante que leíste): si alguien la cambió después, 409.
 */
export async function PATCH(req: Request, ctx: RouteContext<"/api/v1/anuncios/[id]/variantes/[orden]">) {
  return api("escribir", async (a) => {
    const { ad, b } = await adYMarca(await idDe(ctx.params));
    const orden = numero((await ctx.params).orden);
    const d = validar(TextosAnuncio, await cuerpo(req));
    await editarTextosAd(a, b, ad.id, orden, { meta: d.meta, linkedin: d.linkedin, google: d.google }, d.version);
    return adApi((await getAd(ad.id))!);
  });
}
