import { api, cuerpo } from "@/lib/api-v1";
import { ErrorServicio, marcaOError, validar } from "@/lib/servicios/comun";
import { editarMarca, eliminarMarca, marcaApi } from "@/lib/servicios/marcas";
import { Eliminar, MarcaCambios } from "@/lib/servicios/esquemas";
import { coloresDe, getBrand } from "@/lib/marca";

/** La marca completa: voz, colores, tipografías, pilares (con id), redes, cuenta, archivos y quién la lleva. */
export async function GET(_req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]">) {
  return api("leer", async () => marcaApi(await marcaOError((await ctx.params).slug)));
}

/** Cambia el documento de la marca; lo que no mandes se queda. Listas (si, no, pilares) se reemplazan completas. */
export async function PATCH(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]">) {
  return api("escribir", async (a) => {
    const b = await marcaOError((await ctx.params).slug);
    const d = validar(MarcaCambios, await cuerpo(req));
    await editarMarca(a, b, {
      nombre: d.nombre,
      descripcion: d.descripcion,
      voz: d.voz,
      sitio: d.sitio,
      colores: d.colores ? { ...coloresDe(b), ...d.colores } : undefined,
      fuenteTitulos: d.fuente_titulos,
      fuenteTexto: d.fuente_texto,
      fotosBn: d.fotos_bn,
      diagramasVivos: d.diagramas_vivos,
      si: d.si,
      no: d.no,
      pilares: d.pilares?.map((p) => ({ nombre: p.nombre, descripcion: p.descripcion ?? "" })),
    });
    return marcaApi((await getBrand(b.slug))!);
  });
}

/** Elimina la marca con sus posts, topics, anuncios y archivos. No se puede deshacer: pide `confirmar` con el slug. */
export async function DELETE(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]">) {
  return api("escribir", async (a) => {
    const b = await marcaOError((await ctx.params).slug);
    const q = new URL(req.url).searchParams.get("confirmar");
    const confirmar = q ?? validar(Eliminar, await cuerpo(req)).confirmar;
    if (confirmar !== b.slug) throw new ErrorServicio(`Para eliminar, manda confirmar: "${b.slug}". Se borran sus posts, topics, anuncios y archivos, y no se puede deshacer.`);
    await eliminarMarca(a, b);
    return { ok: true, eliminada: b.slug };
  });
}
