import { api, idDe } from "@/lib/api-v1";
import { estadoTopic, topicApi, topicYMarca } from "@/lib/servicios/topics";

export async function POST(_req: Request, ctx: RouteContext<"/api/v1/topics/[id]/descartar">) {
  return api("escribir", async (a) => {
    const { t, b } = await topicYMarca(await idDe(ctx.params));
    await estadoTopic(a, b, t.id, "descartado");
    return topicApi((await topicYMarca(t.id)).t);
  });
}
