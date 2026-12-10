import { api, cuerpo } from "@/lib/api-v1";
import { marcaOError, validar } from "@/lib/servicios/comun";
import { guardarPublicacionDe } from "@/lib/servicios/cuentas";
import { Publicacion } from "@/lib/servicios/esquemas";

/**
 * Publicación automática por red (facebook, instagram): encendida, el agendador publica solo lo aprobado con fecha.
 * Pide el permiso de publicar. Responde cómo quedó (Instagram solo se enciende si la cuenta lo tiene).
 */
export async function PUT(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/publicacion">) {
  return api("publicar", async (a) => {
    const b = await marcaOError((await ctx.params).slug);
    return { publicacion_automatica: await guardarPublicacionDe(a, b, validar(Publicacion, await cuerpo(req))) };
  });
}
