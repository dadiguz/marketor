import { api, conTarea, cuerpo } from "@/lib/api-v1";
import { marcaOError, validar } from "@/lib/servicios/comun";
import { proponerTopicsDe } from "@/lib/servicios/topics";
import { ProponerTopics } from "@/lib/servicios/esquemas";

/** Claude busca temas en la web y los cruza con las fuentes. 202: el resultado de la tarea trae los ids. */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/topics/proponer">) {
  return api(
    "escribir",
    async (a) => {
      const b = await marcaOError((await ctx.params).slug);
      return conTarea(await proponerTopicsDe(a, b, validar(ProponerTopics, await cuerpo(req)).cuantos));
    },
    202,
  );
}
