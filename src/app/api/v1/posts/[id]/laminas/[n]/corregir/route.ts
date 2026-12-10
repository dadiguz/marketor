import { api, conTarea, cuerpo, idDe, numero } from "@/lib/api-v1";
import { validar } from "@/lib/servicios/comun";
import { corregirLaminaPost, postYMarca } from "@/lib/servicios/posts";
import { Comentario } from "@/lib/servicios/esquemas";

/** Claude rehace la lámina n (desde 1) con tu comentario; las demás no cambian. Solo borradores. 202. */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/posts/[id]/laminas/[n]/corregir">) {
  return api(
    "escribir",
    async (a) => {
      const { p, b } = await postYMarca(await idDe(ctx.params));
      const n = numero((await ctx.params).n);
      return conTarea(await corregirLaminaPost(a, b, p.id, n, validar(Comentario, await cuerpo(req)).comentario), { post: p.id });
    },
    202,
  );
}
