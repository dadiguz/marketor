import { api, idDe } from "@/lib/api-v1";
import { descartarPropuestaPost, postYMarca } from "@/lib/servicios/posts";

export async function POST(_req: Request, ctx: RouteContext<"/api/v1/posts/[id]/propuestas/[propuesta]/descartar">) {
  return api("escribir", async (a) => {
    const { p, b } = await postYMarca(await idDe(ctx.params));
    await descartarPropuestaPost(a, b, p.id, (await ctx.params).propuesta);
    return { ok: true };
  });
}
