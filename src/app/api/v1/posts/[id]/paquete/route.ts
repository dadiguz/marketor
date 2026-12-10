import { api, idDe } from "@/lib/api-v1";
import { paquete } from "@/lib/posts";
import { postYMarca } from "@/lib/servicios/posts";

/** Zip para publicar a mano: imágenes, PDF del carrusel y texto. */
export async function GET(_req: Request, ctx: RouteContext<"/api/v1/posts/[id]/paquete">) {
  return api("leer", async () => {
    const { p } = await postYMarca(await idDe(ctx.params));
    return new Response(new Uint8Array(paquete(p)), {
      headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="post-${p.id}-${p.red}${p.fecha ? `-${p.fecha}` : ""}.zip"`, "Cache-Control": "no-store" },
    });
  });
}
