import { api, cuerpo } from "@/lib/api-v1";
import { marcaOError, validar } from "@/lib/servicios/comun";
import { guardarRedes, marcaApi } from "@/lib/servicios/marcas";
import { Redes } from "@/lib/servicios/esquemas";
import { getBrand } from "@/lib/marca";

/**
 * Cadencia por red (activa, idioma, dias 1–7, hora, aprobacion). Solo cambian las redes y campos que mandes.
 * Poner `aprobacion: false` hace que lo generado ahí se apruebe solo: pide el permiso de publicar.
 */
export async function PUT(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/redes">) {
  return api("escribir", async (a) => {
    const b = await marcaOError((await ctx.params).slug);
    await guardarRedes(a, b, validar(Redes, await cuerpo(req)).redes);
    return marcaApi((await getBrand(b.slug))!);
  });
}
