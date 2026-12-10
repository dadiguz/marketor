import { api, conTarea, cuerpo, idDe } from "@/lib/api-v1";
import { validar } from "@/lib/servicios/comun";
import { generarDesdeTopic } from "@/lib/servicios/posts";
import { topicYMarca } from "@/lib/servicios/topics";
import { Generar } from "@/lib/servicios/esquemas";

/**
 * Genera un post por red desde el topic. 202 con los ids de los posts (ya existen, en "generando") y la tarea
 * que termina cuando están listos. Sin permiso de publicar, quedan en borrador aunque la red no pida aprobación.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/topics/[id]/generar">) {
  return api(
    "escribir",
    async (a) => {
      const { t, b } = await topicYMarca(await idDe(ctx.params));
      const d = validar(Generar, await cuerpo(req));
      const { ids, tarea } = await generarDesdeTopic(a, b, t.id, d.redes, !!d.gol);
      return conTarea(tarea, { posts: ids });
    },
    202,
  );
}
