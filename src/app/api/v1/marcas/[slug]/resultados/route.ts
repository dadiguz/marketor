import { api } from "@/lib/api-v1";
import { marcaOError } from "@/lib/servicios/comun";
import { resultadosMarca } from "@/lib/servicios/posts";

/** Lo publicado en los últimos días (?dias=, 30 por defecto, hasta 90) ordenado por interacción, y los totales por red. */
export async function GET(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/resultados">) {
  return api("leer", async () => {
    const b = await marcaOError((await ctx.params).slug);
    const n = Number(new URL(req.url).searchParams.get("dias") ?? 30);
    const dias = Number.isInteger(n) && n >= 1 && n <= 90 ? n : 30;
    const r = await resultadosMarca(b, dias);
    return {
      marca: b.slug,
      dias: r.dias,
      totales: r.totales,
      posts: r.posts.map((p) => ({ id: p.id, red: p.red, titulo: p.titulo, publicado_en: p.publicado_en, enlace: p.enlace, resultados: p.resultado })),
    };
  });
}
