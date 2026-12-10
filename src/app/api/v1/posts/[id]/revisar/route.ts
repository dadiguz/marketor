import { api, conTarea, cuerpo, idDe } from "@/lib/api-v1";
import { validar } from "@/lib/servicios/comun";
import { postYMarca, revisarPost } from "@/lib/servicios/posts";
import { Revisar } from "@/lib/servicios/esquemas";

/** Revisión de calidad con Claude. corregir: true aplica las correcciones a un borrador. 202 con la tarea. */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/posts/[id]/revisar">) {
  return api(
    "escribir",
    async (a) => {
      const { p, b } = await postYMarca(await idDe(ctx.params));
      return conTarea(await revisarPost(a, b, p.id, !!validar(Revisar, await cuerpo(req)).corregir), { post: p.id });
    },
    202,
  );
}
