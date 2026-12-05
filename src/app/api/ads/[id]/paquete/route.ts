import { connection } from "next/server";
import { exigirSesion } from "@/lib/sesion";
import { getAd, paqueteAd } from "@/lib/ads";
import { slugify } from "@/lib/text";

/** Imágenes de todas las variantes en sus formatos, más los textos por plataforma, en un .zip. */
export async function GET(_: Request, ctx: RouteContext<"/api/ads/[id]/paquete">) {
  const negado = await exigirSesion();
  if (negado) return negado;
  await connection();
  const id = Number((await ctx.params).id);
  const ad = Number.isInteger(id) ? await getAd(id) : undefined;
  if (!ad) return new Response("No encontrado", { status: 404 });
  return new Response(new Uint8Array(await paqueteAd(ad)), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="anuncio-${slugify(ad.nombre).slice(0, 40) || ad.id}.zip"` },
  });
}
