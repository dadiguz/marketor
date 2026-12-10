import { api, conTarea, cuerpo, idDe } from "@/lib/api-v1";
import { validar } from "@/lib/servicios/comun";
import { adYMarca, regenerarAnuncio } from "@/lib/servicios/anuncios";
import { RegenerarAnuncio } from "@/lib/servicios/esquemas";
import { variantesDe } from "@/lib/ads";

/** Genera variantes nuevas que reemplazan a las actuales (`variantes`: de 1 a 4; por defecto, las mismas que hay). 202. */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/anuncios/[id]/regenerar">) {
  return api(
    "escribir",
    async (a) => {
      const { ad, b } = await adYMarca(await idDe(ctx.params));
      const d = validar(RegenerarAnuncio, await cuerpo(req));
      const cuantas = d.variantes ?? Math.max((await variantesDe(ad.id)).length, 2);
      return conTarea(await regenerarAnuncio(a, b, ad.id, cuantas), { anuncio: ad.id, variantes: cuantas });
    },
    202,
  );
}
