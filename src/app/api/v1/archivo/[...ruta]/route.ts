import { api } from "@/lib/api-v1";
import { servirArchivo } from "@/lib/archivo";

/** Imágenes de posts y anuncios, archivos de marca y fotos de banco. ?w=160|240|480|720 da una miniatura webp. */
export async function GET(req: Request, ctx: RouteContext<"/api/v1/archivo/[...ruta]">) {
  return api("leer", async () => servirArchivo(req, (await ctx.params).ruta));
}
