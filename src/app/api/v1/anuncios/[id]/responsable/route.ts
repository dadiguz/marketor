import { api, cuerpo, idDe } from "@/lib/api-v1";
import { validar } from "@/lib/servicios/comun";
import { adApi, adYMarca, asignarAnuncio } from "@/lib/servicios/anuncios";
import { Responsable } from "@/lib/servicios/esquemas";
import { getAd } from "@/lib/ads";

/** Quién tiene el anuncio: el id de una persona (ver /equipo) o null. Solo se asigna a personas. */
export async function PUT(req: Request, ctx: RouteContext<"/api/v1/anuncios/[id]/responsable">) {
  return api("escribir", async (a) => {
    const { ad, b } = await adYMarca(await idDe(ctx.params));
    await asignarAnuncio(a, b, ad.id, validar(Responsable, await cuerpo(req)).usuario_id);
    return adApi((await getAd(ad.id))!);
  });
}
