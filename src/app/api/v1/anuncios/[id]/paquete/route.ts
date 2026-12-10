import { api, idDe } from "@/lib/api-v1";
import { paqueteAd } from "@/lib/ads";
import { slugify } from "@/lib/text";
import { adYMarca } from "@/lib/servicios/anuncios";

/** Zip con las imágenes de todas las variantes en sus formatos y los textos por plataforma (textos.csv). */
export async function GET(_req: Request, ctx: RouteContext<"/api/v1/anuncios/[id]/paquete">) {
  return api("leer", async () => {
    const { ad } = await adYMarca(await idDe(ctx.params));
    return new Response(new Uint8Array(await paqueteAd(ad)), {
      headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="anuncio-${slugify(ad.nombre).slice(0, 40) || ad.id}.zip"`, "Cache-Control": "no-store" },
    });
  });
}
