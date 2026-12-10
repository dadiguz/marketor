import { api, cuerpo } from "@/lib/api-v1";
import { marcaOError, validar } from "@/lib/servicios/comun";
import { propuestaAbierta } from "@/lib/propuestas";
import { asignarSemana, propuestaApi } from "@/lib/servicios/semana";
import { Responsable } from "@/lib/servicios/esquemas";

/** Quién tiene la propuesta abierta (una persona, ver /equipo, o null). Sus posts pasan a esa persona. */
export async function PUT(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/semana/responsable">) {
  return api("escribir", async (a) => {
    const b = await marcaOError((await ctx.params).slug);
    await asignarSemana(a, b, validar(Responsable, await cuerpo(req)).usuario_id);
    return propuestaApi(b, (await propuestaAbierta(b.id))!);
  });
}
