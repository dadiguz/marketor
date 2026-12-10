import { api, conTarea, cuerpo, idDe } from "@/lib/api-v1";
import { validar } from "@/lib/servicios/comun";
import { meterGolPost, postYMarca } from "@/lib/servicios/posts";
import { Gol } from "@/lib/servicios/esquemas";

/** gol: true reescribe el texto para cerrar mencionando a la marca; false lo quita. Solo borradores. 202. */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/posts/[id]/gol">) {
  return api(
    "escribir",
    async (a) => {
      const { p, b } = await postYMarca(await idDe(ctx.params));
      return conTarea(await meterGolPost(a, b, p.id, validar(Gol, await cuerpo(req)).gol), { post: p.id });
    },
    202,
  );
}
