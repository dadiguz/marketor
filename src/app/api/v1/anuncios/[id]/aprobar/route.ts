import { api, cuerpo, idDe } from "@/lib/api-v1";
import { validar } from "@/lib/servicios/comun";
import { adApi, adYMarca, aprobarAnuncio } from "@/lib/servicios/anuncios";
import { AprobarAnuncio } from "@/lib/servicios/esquemas";
import { getAd } from "@/lib/ads";

/**
 * Aprueba exactamente lo que revisaste: `versiones` trae la versión de cada variante ({ "1": 3, "2": 1 }); si alguna
 * cambió, 409. Un anuncio no sale solo en ninguna red, así que no pide el permiso de publicar.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/anuncios/[id]/aprobar">) {
  return api("escribir", async (a) => {
    const { ad, b } = await adYMarca(await idDe(ctx.params));
    await aprobarAnuncio(a, b, ad.id, true, validar(AprobarAnuncio, await cuerpo(req)).versiones);
    return adApi((await getAd(ad.id))!);
  });
}
