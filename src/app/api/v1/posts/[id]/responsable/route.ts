import { api, cuerpo, idDe } from "@/lib/api-v1";
import { validar } from "@/lib/servicios/comun";
import { asignarPost, postApi, postYMarca } from "@/lib/servicios/posts";
import { Responsable } from "@/lib/servicios/esquemas";
import { getPost } from "@/lib/posts";

/** Quién tiene el post: el id de una persona (ver /equipo) o null. Solo se asigna a personas. */
export async function PUT(req: Request, ctx: RouteContext<"/api/v1/posts/[id]/responsable">) {
  return api("escribir", async (a) => {
    const { p, b } = await postYMarca(await idDe(ctx.params));
    await asignarPost(a, b, p.id, validar(Responsable, await cuerpo(req)).usuario_id);
    return postApi((await getPost(p.id))!);
  });
}
