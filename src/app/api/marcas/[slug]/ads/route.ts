import { connection } from "next/server";
import { exigirSesion, quien } from "@/lib/sesion";
import { ajeno, mismoOrigen } from "@/lib/origen";
import { marcaDe } from "@/lib/queries";
import { getSecret } from "@/lib/secrets";
import { run } from "@/lib/db";
import { lanzar } from "@/lib/tareas";
import { corta, crearAd, generarAd, guardarBase, OBJETIVOS, PLATAFORMAS, type Objetivo, type Plataforma } from "@/lib/ads";
import { urlPublica } from "@/lib/fuentes";

/** Crea un anuncio (con sus imágenes base) y empieza a generar sus variantes en segundo plano. */
export async function POST(req: Request, ctx: RouteContext<"/api/marcas/[slug]/ads">) {
  const negado = await exigirSesion();
  if (negado) return negado;
  await connection();
  if (!mismoOrigen(req)) return ajeno();
  const b = await marcaDe((await ctx.params).slug);
  if (!b) return Response.json({ error: "Marca no encontrada." }, { status: 404 });
  const fd = await req.formData().catch(() => null);
  if (!fd) return Response.json({ error: "No llegó el formulario." }, { status: 400 });
  const t = (k: string) => String(fd.get(k) ?? "").trim();
  const brief = t("brief");
  const objetivo = t("objetivo") as Objetivo;
  const plataformas = (Object.keys(PLATAFORMAS) as Plataforma[]).filter((p) => fd.get(`p_${p}`) === "on");
  const cuantas = Math.max(1, Math.min(4, Number(t("variantes")) || 2));
  const url = t("url");
  if (brief.length < 10) return Response.json({ error: "Describe qué quieres dar a conocer (al menos una frase)." }, { status: 400 });
  if (!(objetivo in OBJETIVOS)) return Response.json({ error: "Elige el objetivo." }, { status: 400 });
  if (!plataformas.length) return Response.json({ error: "Marca al menos una plataforma." }, { status: 400 });
  if (url && !urlPublica(url)) return Response.json({ error: "La página de destino debe ser una dirección pública (https://…)." }, { status: 400 });
  if (!(await getSecret("anthropic_api_key"))) return Response.json({ error: "Falta conectar Claude en Ajustes." }, { status: 400 });
  const archivos = fd.getAll("base").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 3);
  if (archivos.some((f) => f.size > 25_000_000 || !/^image\//.test(f.type))) return Response.json({ error: "Las imágenes base deben ser JPG, PNG o WebP de hasta 25 MB." }, { status: 400 });

  const yo = await quien();
  const nombre = t("nombre").slice(0, 80) || corta(brief, 60);
  const id = await crearAd(b, { nombre, brief: brief.slice(0, 2000), objetivo, audiencia: t("audiencia").slice(0, 500), oferta: t("oferta").slice(0, 300), url, idioma: t("idioma") === "en" ? "en" : "es", plataformas }, yo);
  try {
    const base: string[] = [];
    for (const [i, f] of archivos.entries()) base.push(await guardarBase(id, i, Buffer.from(await f.arrayBuffer())));
    await run("UPDATE ads SET base_json = ? WHERE id = ?", JSON.stringify(base), id);
  } catch {
    await run("DELETE FROM ads WHERE id = ?", id);
    return Response.json({ error: "No se pudieron leer las imágenes base." }, { status: 400 });
  }
  await lanzar({ brandId: b.id, usuarioId: yo.id, titulo: `Anuncio: ${nombre.slice(0, 50)}`, clave: `ad:${id}` }, async () => {
    const n = await generarAd(b, id, cuantas);
    return { mensaje: `${n} variante(s) listas para revisar.`, enlace: `/marcas/${b.slug}/ads/${id}` };
  });
  return Response.json({ ok: true, id, enlace: `/marcas/${b.slug}/ads/${id}` });
}
