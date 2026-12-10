import { api } from "@/lib/api-v1";
import { marcaOError } from "@/lib/servicios/comun";
import { exportarMarca } from "@/lib/marca";

/** Paquete .zip de la marca: marca.md, logos, fotos, tipografías y referencias leídas. Sin posts. */
export async function GET(_req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/exportar">) {
  return api("leer", async () => {
    const b = await marcaOError((await ctx.params).slug);
    return new Response(new Uint8Array(await exportarMarca(b.slug)), {
      headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${b.slug}.marca.zip"`, "Cache-Control": "no-store" },
    });
  });
}
