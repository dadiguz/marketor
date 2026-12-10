import { api, conTarea, idDe, numero } from "@/lib/api-v1";
import { adYMarca, revisarVarianteAd } from "@/lib/servicios/anuncios";

/** Revisión de calidad de una variante (solo califica y observa; no cambia nada). 202 con la tarea. */
export async function POST(_req: Request, ctx: RouteContext<"/api/v1/anuncios/[id]/variantes/[orden]/revisar">) {
  return api(
    "escribir",
    async (a) => {
      const { ad, b } = await adYMarca(await idDe(ctx.params));
      const orden = numero((await ctx.params).orden);
      return conTarea(await revisarVarianteAd(a, b, ad.id, orden), { anuncio: ad.id, variante: orden });
    },
    202,
  );
}
