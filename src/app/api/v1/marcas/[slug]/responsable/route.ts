import { api, cuerpo } from "@/lib/api-v1";
import { marcaOError, validar } from "@/lib/servicios/comun";
import { asignarMarca, marcaApi } from "@/lib/servicios/marcas";
import { Responsable } from "@/lib/servicios/esquemas";
import { getBrand } from "@/lib/marca";

/** Quién lleva la marca (una persona, ver /equipo, o null). Lo que crea un agente en la marca cae en esa persona. */
export async function PUT(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/responsable">) {
  return api("escribir", async (a) => {
    const b = await marcaOError((await ctx.params).slug);
    await asignarMarca(a, b, validar(Responsable, await cuerpo(req)).usuario_id);
    return marcaApi((await getBrand(b.slug))!, false);
  });
}
