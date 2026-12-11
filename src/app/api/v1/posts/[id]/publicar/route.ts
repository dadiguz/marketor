import { api, idDe } from "@/lib/api-v1";
import { postApi, postYMarca, publicarPost } from "@/lib/servicios/posts";
import { getPost } from "@/lib/posts";

/** Publica ya en la red conectada (Facebook, Instagram o LinkedIn). Solo con el permiso "publicar". */
export async function POST(_req: Request, ctx: RouteContext<"/api/v1/posts/[id]/publicar">) {
  return api("publicar", async (a) => {
    const { p, b } = await postYMarca(await idDe(ctx.params));
    const r = await publicarPost(a, b, p.id);
    return { enlace: r.enlace, post: await postApi((await getPost(p.id))!) };
  });
}
