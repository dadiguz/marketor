import { api, cuerpo } from "@/lib/api-v1";
import { marcaOError, validar } from "@/lib/servicios/comun";
import { crearTopic, listarTopics, topicYMarca, topicApi } from "@/lib/servicios/topics";
import { TopicNuevo } from "@/lib/servicios/esquemas";

/** Topics de la marca, del más nuevo al más viejo. Filtro: ?estado=nuevo|usado|descartado, ?limite= */
export async function GET(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/topics">) {
  return api("leer", async () => {
    const b = await marcaOError((await ctx.params).slug);
    const q = new URL(req.url).searchParams;
    return { topics: await listarTopics(b, q.get("estado") ?? undefined, Number(q.get("limite")) || 200) };
  });
}

export async function POST(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/topics">) {
  return api(
    "escribir",
    async (a) => {
      const b = await marcaOError((await ctx.params).slug);
      const d = validar(TopicNuevo, await cuerpo(req));
      const id = await crearTopic(a, b, { titulo: d.titulo, notas: d.notas, tipo: d.tipo, pilar: d.pilar_id, url: d.url });
      return topicApi((await topicYMarca(id)).t);
    },
    201,
  );
}
