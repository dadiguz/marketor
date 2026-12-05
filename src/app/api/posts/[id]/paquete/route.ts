import { exigirSesion } from "@/lib/sesion";
import { connection } from "next/server";
import { getPost, paquete } from "@/lib/posts";

/** Paquete para publicar a mano: imágenes, PDF del carrusel y texto. */
export async function GET(_: Request, ctx: RouteContext<"/api/posts/[id]/paquete">) {
  const negado = await exigirSesion();
  if (negado) return negado;
  await connection();
  const { id } = await ctx.params;
  const p = /^\d+$/.test(id) ? await getPost(Number(id)) : undefined;
  if (!p) return new Response("No encontrado", { status: 404 });
  return new Response(new Uint8Array(paquete(p)), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="post-${p.id}-${p.red}${p.fecha ? `-${p.fecha}` : ""}.zip"`, "Cache-Control": "no-store" },
  });
}
