import { api } from "@/lib/api-v1";
import { exigirClaude, marcaOError } from "@/lib/servicios/comun";
import { leerReferencias } from "@/lib/servicios/marcas";

/** Claude lee en segundo plano las referencias que faltan. Responde cuántas; GET /referencias dice cuándo terminó (leyendo). */
export async function POST(_req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/referencias/leer">) {
  return api(
    "escribir",
    async (a) => {
      const b = await marcaOError((await ctx.params).slug);
      await exigirClaude();
      const n = await leerReferencias(a, b);
      return { leyendo: n, referencias: `/api/v1/marcas/${b.slug}/referencias` };
    },
    202,
  );
}
