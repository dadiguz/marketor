import { api, cuerpo } from "@/lib/api-v1";
import { marcaOError, validar } from "@/lib/servicios/comun";
import { agregarFuente, listarFuentes } from "@/lib/servicios/topics";
import { FuenteNueva } from "@/lib/servicios/esquemas";

/** Fuentes de topics de la marca (RSS, daily.dev, X). Las de X cobran por lectura. */
export async function GET(_req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/fuentes">) {
  return api("leer", async () => ({ fuentes: await listarFuentes(await marcaOError((await ctx.params).slug)) }));
}

/** Agrega una fuente. RSS y daily.dev se leen de una vez; X no (se lee con /fuentes/{id}/leer y confirmar_costo). */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/fuentes">) {
  return api(
    "escribir",
    async (a) => {
      const b = await marcaOError((await ctx.params).slug);
      const d = validar(FuenteNueva, await cuerpo(req));
      return agregarFuente(a, b, { tipo: d.tipo, valor: d.valor, nombre: d.nombre, dailydev: d.dailydev });
    },
    201,
  );
}
