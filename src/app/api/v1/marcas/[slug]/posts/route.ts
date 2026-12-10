import { api, cuerpo } from "@/lib/api-v1";
import { ErrorServicio, marcaOError, validar } from "@/lib/servicios/comun";
import { crearPostManual, listarPosts, postApi } from "@/lib/servicios/posts";
import { PostNuevo } from "@/lib/servicios/esquemas";
import { getPost } from "@/lib/posts";

/** Posts de la marca. Filtros: ?estado=, ?red=, ?desde=AAAA-MM-DD, ?hasta=, ?asignado=<id>|yo, ?limite= */
export async function GET(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/posts">) {
  return api("leer", async (a) => {
    const b = await marcaOError((await ctx.params).slug);
    const q = new URL(req.url).searchParams;
    const asignado = q.get("asignado");
    if (asignado && asignado !== "yo" && !/^\d+$/.test(asignado)) throw new ErrorServicio("asignado: un id de usuario o “yo”.");
    return {
      posts: await listarPosts(b, {
        estado: q.get("estado") ?? undefined,
        red: q.get("red") ?? undefined,
        desde: q.get("desde") ?? undefined,
        hasta: q.get("hasta") ?? undefined,
        asignado: asignado === "yo" ? a.id : asignado ? Number(asignado) : undefined,
        limite: Number(q.get("limite")) || undefined,
      }),
    };
  });
}

/** Post hecho a mano. Sin fecha, toma el siguiente día libre de su red (fecha: null lo deja sin fecha). */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/posts">) {
  return api(
    "escribir",
    async (a) => {
      const b = await marcaOError((await ctx.params).slug);
      const d = validar(PostNuevo, await cuerpo(req));
      const id = await crearPostManual(a, b, d.red, { titulo: d.titulo, copy: d.copy, tipo: d.tipo, pilar: d.pilar_id, fecha: d.fecha, hora: d.hora, diseno: d.diseno });
      return postApi((await getPost(id))!);
    },
    201,
  );
}
