import { api, idDe } from "@/lib/api-v1";
import { marcaOError } from "@/lib/servicios/comun";
import { quitarDeSemana } from "@/lib/servicios/semana";

/** Quita un post de la propuesta abierta: se borra y su topic vuelve a quedar libre. */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/semana/posts/[id]">) {
  return api("escribir", async (a) => {
    const b = await marcaOError((await ctx.params).slug);
    await quitarDeSemana(a, b, await idDe(ctx.params));
    return { ok: true };
  });
}
