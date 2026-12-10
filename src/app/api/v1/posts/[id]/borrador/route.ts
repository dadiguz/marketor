import { api, idDe } from "@/lib/api-v1";
import { cambiarEstadoPost, postApi, postYMarca } from "@/lib/servicios/posts";
import { getPost } from "@/lib/posts";

/** Regresa el post a borrador (quita aprobación y publicación). */
export async function POST(_req: Request, ctx: RouteContext<"/api/v1/posts/[id]/borrador">) {
  return api("escribir", async (a) => {
    const { p, b } = await postYMarca(await idDe(ctx.params));
    const mensaje = await cambiarEstadoPost(a, b, p.id, "borrador");
    return { mensaje, post: await postApi((await getPost(p.id))!) };
  });
}
