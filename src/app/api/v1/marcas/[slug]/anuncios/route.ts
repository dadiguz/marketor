import { api, archivosDe, asignadoDe, conTarea, cuerpo, esMultipart, formulario } from "@/lib/api-v1";
import { ErrorServicio, marcaOError, validar } from "@/lib/servicios/comun";
import { adApi, crearAnuncio, listarAnuncios } from "@/lib/servicios/anuncios";
import { AnuncioNuevo } from "@/lib/servicios/esquemas";
import { getAd } from "@/lib/ads";

/** Anuncios de la marca, del más nuevo al más viejo. Filtros: ?estado=, ?asignado=<id>|yo, ?limite= */
export async function GET(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/anuncios">) {
  return api("leer", async (a) => {
    const b = await marcaOError((await ctx.params).slug);
    const q = new URL(req.url).searchParams;
    return { anuncios: await listarAnuncios(b, { estado: q.get("estado") ?? undefined, asignado: asignadoDe(q, a), limite: Number(q.get("limite")) || undefined }) };
  });
}

const MAX_BASE = 3;

/** Campos del formulario multipart como el cuerpo JSON (plataformas: repetido o separado por comas). */
function desdeFormulario(fd: FormData) {
  const t = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" && v.trim() !== "" ? v.trim() : undefined;
  };
  const num = (k: string) => (t(k) === undefined ? undefined : Number(t(k)));
  return {
    brief: t("brief"),
    objetivo: t("objetivo"),
    plataformas: fd.getAll("plataformas").flatMap((v) => (typeof v === "string" ? v.split(",") : [])).map((v) => v.trim()).filter(Boolean),
    variantes: num("variantes"),
    nombre: t("nombre"),
    audiencia: t("audiencia"),
    oferta: t("oferta"),
    url: t("url"),
    idioma: t("idioma"),
    asignar_a: num("asignar_a"),
  };
}

/**
 * Crea un anuncio y empieza a generar sus variantes (202 con el anuncio y la tarea). JSON sin imágenes, o
 * multipart/form-data con los mismos campos y hasta 3 imágenes en el campo `base` (JPG, PNG o WebP, 25 MB).
 * Queda del responsable de la marca, o de `asignar_a`.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/anuncios">) {
  return api(
    "escribir",
    async (a) => {
      const b = await marcaOError((await ctx.params).slug);
      let crudo: unknown;
      let base: File[] = [];
      if (esMultipart(req)) {
        const fd = await formulario(req);
        base = archivosDe(fd, "base");
        if (base.length > MAX_BASE) throw new ErrorServicio(`base: hasta ${MAX_BASE} imágenes.`);
        crudo = desdeFormulario(fd);
      } else {
        crudo = await cuerpo(req);
      }
      const d = validar(AnuncioNuevo, crudo);
      const imagenes = await Promise.all(base.map(async (f) => ({ datos: Buffer.from(await f.arrayBuffer()), tipo: f.type })));
      const { id, tarea } = await crearAnuncio(a, b, d, imagenes, d.asignar_a);
      return conTarea(tarea, { anuncio: await adApi((await getAd(id))!) });
    },
    202,
  );
}
