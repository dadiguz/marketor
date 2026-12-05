import { exigirSesion } from "@/lib/sesion";
import { connection } from "next/server";
import { exportarMarca, getBrand } from "@/lib/marca";

/** Descarga el paquete de la marca: marca.md, logos, fotos, tipografías y referencias. Sin posts. */
export async function GET(_: Request, ctx: RouteContext<"/api/marcas/[slug]/exportar">) {
  const negado = await exigirSesion();
  if (negado) return negado;
  await connection();
  const { slug } = await ctx.params;
  if (!await getBrand(slug)) return new Response("No encontrada", { status: 404 });
  return new Response(new Uint8Array(await exportarMarca(slug)), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${slug}.marca.zip"`, "Cache-Control": "no-store" },
  });
}
