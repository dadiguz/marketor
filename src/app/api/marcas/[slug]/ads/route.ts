import { connection } from "next/server";
import { exigirSesion, quien } from "@/lib/sesion";
import { ajeno, mismoOrigen } from "@/lib/origen";
import { ErrorServicio, marcaOError, persona } from "@/lib/servicios/comun";
import { crearAnuncio } from "@/lib/servicios/anuncios";
import { PLATAFORMAS } from "@/lib/ads";

/** Crea un anuncio (con sus imágenes base) y empieza a generar sus variantes en segundo plano. */
export async function POST(req: Request, ctx: RouteContext<"/api/marcas/[slug]/ads">) {
  const negado = await exigirSesion();
  if (negado) return negado;
  await connection();
  if (!mismoOrigen(req)) return ajeno();
  const fd = await req.formData().catch(() => null);
  if (!fd) return Response.json({ error: "No llegó el formulario." }, { status: 400 });
  const t = (k: string) => String(fd.get(k) ?? "").trim();
  try {
    const b = await marcaOError((await ctx.params).slug);
    const imagenes = await Promise.all(
      fd.getAll("base").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 3).map(async (f) => ({ datos: Buffer.from(await f.arrayBuffer()), tipo: f.type })),
    );
    const { id } = await crearAnuncio(
      persona(await quien()), b,
      { brief: t("brief"), objetivo: t("objetivo"), plataformas: Object.keys(PLATAFORMAS).filter((p) => fd.get(`p_${p}`) === "on"), variantes: Number(t("variantes")) || 2, nombre: t("nombre"), audiencia: t("audiencia"), oferta: t("oferta"), url: t("url"), idioma: t("idioma") },
      imagenes,
    );
    return Response.json({ ok: true, id, enlace: `/marcas/${b.slug}/ads/${id}` });
  } catch (e) {
    if (e instanceof ErrorServicio) return Response.json({ error: e.message }, { status: e.status === 422 ? 400 : e.status });
    throw e;
  }
}
