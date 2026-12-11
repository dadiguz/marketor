import { api, idDe } from "@/lib/api-v1";
import { borrarDeRedPost, postApi, postYMarca } from "@/lib/servicios/posts";
import { getPost } from "@/lib/posts";

/**
 * Borra de la red (Facebook, Instagram o LinkedIn) un post publicado; en Marketor vuelve a borrador. Solo con el
 * permiso "publicar". `resultado`: "borrado" o "no_existia" (la red dijo que ya no estaba). Si la red no deja, 409.
 */
export async function POST(_req: Request, ctx: RouteContext<"/api/v1/posts/[id]/borrar-de-red">) {
  return api("publicar", async (a) => {
    const { p, b } = await postYMarca(await idDe(ctx.params));
    const r = await borrarDeRedPost(a, b, p.id);
    return { ...r, post: await postApi((await getPost(p.id))!) };
  });
}
