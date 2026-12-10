import { api, cuerpo, idDe } from "@/lib/api-v1";
import { validar } from "@/lib/servicios/comun";
import { cambiarEstadoPost, postApi, postYMarca } from "@/lib/servicios/posts";
import { ConVersion } from "@/lib/servicios/esquemas";
import { getPost } from "@/lib/posts";

/**
 * Aprueba exactamente la versión que revisaste (`version`; 409 si cambió). Donde la marca publica sola lo
 * aprobado, aprobar es publicar: sin el permiso "publicar" responde 403.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/posts/[id]/aprobar">) {
  return api("escribir", async (a) => {
    const { p, b } = await postYMarca(await idDe(ctx.params));
    const mensaje = await cambiarEstadoPost(a, b, p.id, "aprobado", validar(ConVersion, await cuerpo(req)).version);
    return { mensaje, post: await postApi((await getPost(p.id))!) };
  });
}
