import { api, conTarea, cuerpo } from "@/lib/api-v1";
import { marcaOError, validar } from "@/lib/servicios/comun";
import { proponerPostsDe } from "@/lib/servicios/posts";
import { Proponer } from "@/lib/servicios/esquemas";

/** Propone posts (usa topics sin usar y busca más si faltan). 202: el resultado de la tarea trae los ids. */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/posts/proponer">) {
  return api(
    "escribir",
    async (a) => {
      const b = await marcaOError((await ctx.params).slug);
      const d = validar(Proponer, await cuerpo(req));
      return conTarea(await proponerPostsDe(a, b, d.cuantos, d.redes, !!d.gol));
    },
    202,
  );
}
