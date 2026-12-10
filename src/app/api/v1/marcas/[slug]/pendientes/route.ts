import { api, asignadoDe } from "@/lib/api-v1";
import { marcaOError } from "@/lib/servicios/comun";
import { pendientesDe } from "@/lib/servicios/marcas";

/** Lo que hay que hacer hoy en la marca: toca publicar, por revisar, fallidos, generando y días sin post. ?asignado=yo|<id> */
export async function GET(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/pendientes">) {
  return api("leer", async (a) => pendientesDe(await marcaOError((await ctx.params).slug), asignadoDe(new URL(req.url).searchParams, a)));
}
