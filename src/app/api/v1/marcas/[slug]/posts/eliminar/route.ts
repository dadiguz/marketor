import { api, cuerpo } from "@/lib/api-v1";
import { marcaOError, validar } from "@/lib/servicios/comun";
import { eliminarPosts } from "@/lib/servicios/posts";
import { Ids } from "@/lib/servicios/esquemas";

/** Elimina varios posts. Los que Claude está trabajando se saltan (vienen en `ocupados`). */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/posts/eliminar">) {
  return api("escribir", async (a) => {
    const b = await marcaOError((await ctx.params).slug);
    return eliminarPosts(a, b, validar(Ids, await cuerpo(req)).ids);
  });
}
