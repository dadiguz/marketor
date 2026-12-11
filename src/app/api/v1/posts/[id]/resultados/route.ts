import { api, bool, idDe } from "@/lib/api-v1";
import { postYMarca, resultadosPost } from "@/lib/servicios/posts";

/**
 * Estadísticas del post publicado (la última lectura guardada). Con ?actualizar=1 las lee de nuevo en la red.
 * `resultados` es null si el post no está publicado en una red que Marketor lee.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/v1/posts/[id]/resultados">) {
  return api("leer", async () => {
    const { p, b } = await postYMarca(await idDe(ctx.params));
    const r = await resultadosPost(b, p.id, bool(new URL(req.url).searchParams.get("actualizar")));
    return { post_id: p.id, red: p.red, estado: p.estado, enlace: p.enlace, externo_id: p.externo_id, resultados: r };
  });
}
