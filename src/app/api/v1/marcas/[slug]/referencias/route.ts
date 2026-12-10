import { api } from "@/lib/api-v1";
import { marcaOError } from "@/lib/servicios/comun";
import { listarReferencias } from "@/lib/servicios/marcas";

/** Referencias (screenshots de posts que gustan) y lo que Claude leyó de cada una. Se suben por /archivos con carpeta=referencias. */
export async function GET(_req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/referencias">) {
  return api("leer", async () => listarReferencias(await marcaOError((await ctx.params).slug)));
}
