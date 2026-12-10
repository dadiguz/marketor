import { api, conTarea, idDe } from "@/lib/api-v1";
import { postYMarca, regenerarPost, tareaDeEspera } from "@/lib/servicios/posts";

/** Claude vuelve a hacer el post con el mismo topic, red y fecha. El post nuevo tiene OTRO id (viene en `post`). */
export async function POST(_req: Request, ctx: RouteContext<"/api/v1/posts/[id]/regenerar">) {
  return api(
    "escribir",
    async (a) => {
      const { p, b } = await postYMarca(await idDe(ctx.params));
      const nuevo = await regenerarPost(a, b, p.id);
      return conTarea(await tareaDeEspera(a, b, [nuevo], `Volver a generar: ${p.titulo || "post"}`), { post: nuevo, anterior: p.id });
    },
    202,
  );
}
