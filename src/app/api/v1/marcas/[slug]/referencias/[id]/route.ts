import { api, idDe } from "@/lib/api-v1";
import { marcaOError } from "@/lib/servicios/comun";
import { quitarReferencia } from "@/lib/servicios/marcas";

export async function DELETE(_req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/referencias/[id]">) {
  return api("escribir", async (a) => {
    await quitarReferencia(a, await marcaOError((await ctx.params).slug), await idDe(ctx.params));
    return { ok: true };
  });
}
