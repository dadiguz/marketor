import { api, archivosDe, formulario } from "@/lib/api-v1";
import { marcaOError } from "@/lib/servicios/comun";
import { archivosApi, subirArchivos } from "@/lib/servicios/marcas";

/** Logos, fotos, tipografías y referencias de la marca, con su URL. */
export async function GET(_req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/archivos">) {
  return api("leer", async () => archivosApi(await marcaOError((await ctx.params).slug)));
}

/**
 * Sube archivos (multipart/form-data): `carpeta` (logos, fotos, fuentes o referencias) y uno o más `archivos`.
 * En logos, `como` (logo, logo-claro, isotipo) reemplaza ese papel. Responde cuántos se guardaron y cuáles no.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/archivos">) {
  return api(
    "escribir",
    async (a) => {
      const b = await marcaOError((await ctx.params).slug);
      const fd = await formulario(req);
      const archivos = await Promise.all(archivosDe(fd, "archivos").map(async (f) => ({ nombre: f.name, datos: Buffer.from(await f.arrayBuffer()) })));
      const r = await subirArchivos(a, b, String(fd.get("carpeta") ?? ""), archivos, String(fd.get("como") ?? ""));
      return { ...r, archivos: archivosApi(b) };
    },
    201,
  );
}
