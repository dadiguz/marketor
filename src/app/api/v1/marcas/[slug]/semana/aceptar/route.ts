import { api, cuerpo } from "@/lib/api-v1";
import { marcaOError, validar } from "@/lib/servicios/comun";
import { aceptarSemana } from "@/lib/servicios/semana";
import { ConPropuesta } from "@/lib/servicios/esquemas";

/**
 * Acepta la propuesta abierta: sus posts entran al calendario. `propuesta` (su id) es la que revisaste: 409 si la abierta
 * ya es otra; con llave es obligatoria (422 si falta). Sin permiso de publicar, en redes donde la marca publica sola los posts quedan en borrador.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/semana/aceptar">) {
  return api("escribir", async (a) => {
    const b = await marcaOError((await ctx.params).slug);
    const r = await aceptarSemana(a, b, validar(ConPropuesta, await cuerpo(req)).propuesta);
    return { propuesta: r.propuesta.id, calendarizados: r.calendarizados, aprobados: r.aprobados, en_borrador_por_permiso: r.enBorrador, mensaje: r.mensaje, calendario: `/api/v1/marcas/${b.slug}/calendario?mes=${r.propuesta.semana.slice(0, 7)}` };
  });
}
