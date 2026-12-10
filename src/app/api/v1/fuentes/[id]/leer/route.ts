import { api, cuerpo, idDe } from "@/lib/api-v1";
import { validar } from "@/lib/servicios/comun";
import { fuenteYMarca, leerFuentesDe } from "@/lib/servicios/topics";
import { Leer } from "@/lib/servicios/esquemas";

/** Lee una fuente. Si es de X, cobra: sin confirmar_costo: true responde 409 con lo que costaría. */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/fuentes/[id]/leer">) {
  return api("escribir", async (a) => {
    const { f, b } = await fuenteYMarca(await idDe(ctx.params));
    return leerFuentesDe(a, b, f.id, !!validar(Leer, await cuerpo(req)).confirmar_costo);
  });
}
