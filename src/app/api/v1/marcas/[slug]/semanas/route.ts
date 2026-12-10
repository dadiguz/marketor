import { api } from "@/lib/api-v1";
import { marcaOError } from "@/lib/servicios/comun";
import { semanasDe } from "@/lib/servicios/semana";

/** Semanas que se pueden proponer (esta y las 11 siguientes, por su lunes) con los días que les faltan. */
export async function GET(_req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/semanas">) {
  return api("leer", async () => semanasDe(await marcaOError((await ctx.params).slug)));
}
