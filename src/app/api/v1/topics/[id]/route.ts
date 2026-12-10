import { api, idDe } from "@/lib/api-v1";
import { topicApi, topicYMarca } from "@/lib/servicios/topics";

export async function GET(_req: Request, ctx: RouteContext<"/api/v1/topics/[id]">) {
  return api("leer", async () => topicApi((await topicYMarca(await idDe(ctx.params))).t));
}
