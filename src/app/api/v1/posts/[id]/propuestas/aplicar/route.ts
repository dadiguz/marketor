import { api, conTarea, cuerpo, idDe } from "@/lib/api-v1";
import { validar } from "@/lib/servicios/comun";
import { aplicarPropuestasPost, postApi, postYMarca } from "@/lib/servicios/posts";
import { Aplicar } from "@/lib/servicios/esquemas";
import { getPost } from "@/lib/posts";

/** Aplica propuestas de la revisión (ids de revision.propuestas, o "todas"). Lanza una segunda revisión. */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/posts/[id]/propuestas/aplicar">) {
  return api("escribir", async (a) => {
    const { p, b } = await postYMarca(await idDe(ctx.params));
    const d = validar(Aplicar, await cuerpo(req));
    const r = await aplicarPropuestasPost(a, b, p.id, d.propuestas, d.version);
    const post = await postApi((await getPost(p.id))!);
    return r.tarea ? conTarea(r.tarea, { aplicadas: r.aplicadas, laminas_sin_foto: r.sinFoto, post }) : { aplicadas: r.aplicadas, laminas_sin_foto: r.sinFoto, post };
  });
}
