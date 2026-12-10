import { api, cuerpo, idDe } from "@/lib/api-v1";
import { validar } from "@/lib/servicios/comun";
import { editarPost, eliminarPost, postApi, postYMarca } from "@/lib/servicios/posts";
import { PostCambios } from "@/lib/servicios/esquemas";
import { getPost } from "@/lib/posts";

/** El post completo: texto, diseño, imágenes (con miniaturas ?w=480), revisión, versión y quién lo tiene. */
export async function GET(_req: Request, ctx: RouteContext<"/api/v1/posts/[id]">) {
  return api("leer", async () => postApi((await postYMarca(await idDe(ctx.params))).p));
}

/**
 * Cambia el post. Exige `version` (la que leíste): si alguien lo cambió después, 409. Lo que no mandes se queda.
 * Si cambia el diseño, la imagen se vuelve a dibujar y la revisión anterior se borra.
 */
export async function PATCH(req: Request, ctx: RouteContext<"/api/v1/posts/[id]">) {
  return api("escribir", async (a) => {
    const { p, b } = await postYMarca(await idDe(ctx.params));
    const d = validar(PostCambios, await cuerpo(req));
    const r = await editarPost(a, b, p.id, { titulo: d.titulo, copy: d.copy, tipo: d.tipo, pilar: d.pilar_id, fecha: d.fecha, hora: d.hora, diseno: d.diseno }, d.version);
    return { ...(await postApi((await getPost(p.id))!)), imagen_redibujada: r.cambioImagen, laminas_sin_foto: r.sinFoto };
  });
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/v1/posts/[id]">) {
  return api("escribir", async (a) => {
    const { p, b } = await postYMarca(await idDe(ctx.params));
    await eliminarPost(a, b, p.id);
    return { ok: true };
  });
}
