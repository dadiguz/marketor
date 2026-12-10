import { api } from "@/lib/api-v1";
import { hoy } from "@/lib/fechas";
import { marcaOError } from "@/lib/servicios/comun";
import { calendarioDe } from "@/lib/servicios/semana";

/** El calendario de un mes (?mes=AAAA-MM, por defecto el actual): posts, los que no tienen fecha y los días sin post. */
export async function GET(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/calendario">) {
  return api("leer", async () => calendarioDe(await marcaOError((await ctx.params).slug), new URL(req.url).searchParams.get("mes") || hoy().slice(0, 7)));
}
