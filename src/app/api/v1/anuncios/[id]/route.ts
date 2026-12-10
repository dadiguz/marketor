import { api, idDe } from "@/lib/api-v1";
import { adApi, adYMarca, eliminarAnuncio } from "@/lib/servicios/anuncios";

/** El anuncio completo: brief, imágenes base y sus variantes con versión, textos, diseño, imágenes por formato y revisión. */
export async function GET(_req: Request, ctx: RouteContext<"/api/v1/anuncios/[id]">) {
  return api("leer", async () => adApi((await adYMarca(await idDe(ctx.params))).ad));
}

/** Elimina el anuncio con sus imágenes (409 mientras Claude lo trabaja). */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/v1/anuncios/[id]">) {
  return api("escribir", async (a) => {
    const { ad, b } = await adYMarca(await idDe(ctx.params));
    await eliminarAnuncio(a, b, ad.id);
    return { ok: true };
  });
}
