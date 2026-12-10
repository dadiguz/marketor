import { api, idDe } from "@/lib/api-v1";
import { adApi, adYMarca, aprobarAnuncio } from "@/lib/servicios/anuncios";
import { getAd } from "@/lib/ads";

/** Regresa el anuncio a borrador. */
export async function POST(_req: Request, ctx: RouteContext<"/api/v1/anuncios/[id]/borrador">) {
  return api("escribir", async (a) => {
    const { ad, b } = await adYMarca(await idDe(ctx.params));
    await aprobarAnuncio(a, b, ad.id, false);
    return adApi((await getAd(ad.id))!);
  });
}
