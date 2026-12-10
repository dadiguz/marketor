import { all, get, run } from "../db";
import type { Brand } from "../marca";
import {
  baseDe, borrarAd, copyDe, corregirVariante, corta, crearAd, CopyAd, disenoDe, FORMATOS, formatosPara, generarAd, getAd, guardarBase, OBJETIVOS,
  PLATAFORMAS, plataformasDe, revisarVariante, revisionAdDe, variantesDe, type Ad, type Objetivo, type Plataforma, type Variante,
} from "../ads";
import { urlPublica } from "../fuentes";
import { lanzar, ocupado } from "../tareas";
import { asignadoAl, esPersona, responsableApi } from "../responsables";
import { auditar, conOcupado, ErrorServicio, exigirClaude, hace, marcaPorId, noOcupado, type Quien } from "./comun";

/**
 * Anuncios: lo que hacen la pantalla y la API. Un anuncio no sale solo en ninguna red (sus imágenes y textos se
 * usan a mano en cada plataforma), así que aprobarlo no necesita el permiso de publicar.
 */

const NO_ENCONTRADO = "Anuncio no encontrado.";

/** El anuncio, si es de esa marca; si no, 404. */
export async function adDe(b: Brand, id: number): Promise<Ad> {
  const ad = await getAd(id);
  if (!ad || ad.brand_id !== b.id) throw new ErrorServicio(NO_ENCONTRADO, 404);
  return ad;
}

/** El anuncio y su marca, por id (para la API). */
export async function adYMarca(id: number): Promise<{ ad: Ad; b: Brand }> {
  const ad = await getAd(id);
  if (!ad) throw new ErrorServicio(NO_ENCONTRADO, 404);
  return { ad, b: await marcaPorId(ad.brand_id) };
}

async function varianteDe(ad: Ad, orden: number): Promise<Variante> {
  const v = Number.isInteger(orden) ? (await variantesDe(ad.id)).find((x) => x.orden === orden) : undefined;
  if (!v) throw new ErrorServicio("Esa variante no existe.", 404);
  return v;
}

/** Quién cambió la variante por última vez y hace cuánto, para el aviso de versión. */
async function ultimoCambio(adId: number, orden: number): Promise<string> {
  const r = await get<{ quien: string; minutos: number }>(
    `SELECT COALESCE(u.nombre, a.quien) AS quien, CAST(extract(epoch FROM (datetime('now')::timestamp - a.fecha::timestamp)) / 60 AS INTEGER) AS minutos
     FROM audit_log a LEFT JOIN usuarios u ON u.id = a.usuario_id
     WHERE a.que IN ('ad_textos', 'ad_corregido', 'ad_regenerado') AND (a.detalle = ? OR a.detalle = ?)
     ORDER BY a.id DESC LIMIT 1`,
    `${adId}:${orden}`,
    String(adId),
  );
  return r ? `${r.quien} cambió esta variante ${hace(r.minutos)}` : "Esta variante cambió mientras la tenías abierta";
}

/* ---------- Lectura ---------- */

const archivo = (adId: number, rel: string, v: string, w?: number) => `/api/v1/archivo/ads/${adId}/${rel}?v=${encodeURIComponent(v)}${w ? `&w=${w}` : ""}`;
const persona = (id: number | null | undefined, nombre: string | null | undefined) => (id ? { id, nombre: nombre ?? "" } : null);

/** Un anuncio como lo ve la API: sus variantes (con versión, textos, diseño e imágenes por formato), quién lo tiene y si Claude lo trabaja. */
export async function adApi(ad: Ad, completo = true) {
  const asignado = ad.asignado_id ? await get<{ nombre: string }>("SELECT nombre FROM usuarios WHERE id = ?", ad.asignado_id) : undefined;
  const marca = (await get<{ slug: string }>("SELECT slug FROM brands WHERE id = ?", ad.brand_id))?.slug ?? null;
  const enCurso = await ocupado(`ad:${ad.id}`);
  const formatos = formatosPara(plataformasDe(ad));
  const vs = await variantesDe(ad.id);
  const imagenes = (v: Variante) =>
    formatos.map((f) => ({ formato: f, ancho: FORMATOS[f].ancho, alto: FORMATOS[f].alto, url: archivo(ad.id, `v${v.orden}/${f}.jpg`, v.actualizado_en), miniatura: archivo(ad.id, `v${v.orden}/${f}.jpg`, v.actualizado_en, 480) }));
  const base = {
    id: ad.id,
    marca,
    nombre: ad.nombre,
    estado: ad.estado,
    error: ad.error,
    objetivo: ad.objetivo,
    plataformas: plataformasDe(ad),
    formatos,
    idioma: ad.idioma,
    creado_por: persona(ad.creado_por_id, ad.creador_nombre) ?? (ad.creado_por ? { id: null, nombre: ad.creado_por } : null),
    asignado: persona(ad.asignado_id, asignado?.nombre),
    responsable: responsableApi(ad),
    aprobado_por: persona(ad.aprobado_por_id, ad.aprobador_nombre),
    aprobado_en: ad.aprobado_en,
    ocupado: enCurso ? { tarea: enCurso.id, titulo: enCurso.titulo, pedido_por: enCurso.persona } : null,
    creado_en: ad.creado_en,
    actualizado_en: ad.actualizado_en,
  };
  if (!completo) {
    const v1 = vs[0];
    return { ...base, variantes: vs.length, portada: v1 && formatos[0] ? archivo(ad.id, `v${v1.orden}/${formatos[0]}.jpg`, v1.actualizado_en, 480) : null };
  }
  return {
    ...base,
    brief: ad.brief,
    audiencia: ad.audiencia,
    oferta: ad.oferta,
    url: ad.url,
    base: baseDe(ad).map((f) => ({ url: archivo(ad.id, `base/${f}`, ad.creado_en), miniatura: archivo(ad.id, `base/${f}`, ad.creado_en, 480) })),
    variantes: vs.map((v) => {
      const rev = revisionAdDe(v);
      return { orden: v.orden, angulo: v.angulo, version: v.version, copy: copyDe(v), diseno: disenoDe(v), imagenes: imagenes(v), revision: rev, calificacion: rev && !rev.error ? rev.calificacion : null, actualizado_en: v.actualizado_en };
    }),
    paquete: vs.length ? `/api/v1/anuncios/${ad.id}/paquete` : null,
  };
}

export type FiltroAds = { estado?: string; asignado?: number; limite?: number };

export async function listarAnuncios(b: Brand, f: FiltroAds = {}) {
  if (f.estado && !["generando", "borrador", "aprobado", "fallido"].includes(f.estado)) throw new ErrorServicio("estado: generando, borrador, aprobado o fallido.");
  const where = ["brand_id = ?"];
  const ps: (string | number)[] = [b.id];
  if (f.estado) {
    where.push("estado = ?");
    ps.push(f.estado);
  }
  if (f.asignado) {
    where.push("asignado_id = ?");
    ps.push(f.asignado);
  }
  const ids = await all<{ id: number }>(`SELECT id FROM ads WHERE ${where.join(" AND ")} ORDER BY id DESC LIMIT ?`, ...ps, Math.max(1, Math.min(500, f.limite ?? 200)));
  const out = [];
  for (const { id } of ids) {
    const ad = await getAd(id);
    if (ad) out.push(await adApi(ad, false));
  }
  return out;
}

/* ---------- Crear ---------- */

export type DatosAd = { brief: string; objetivo: string; plataformas: string[]; variantes?: number; nombre?: string; audiencia?: string; oferta?: string; url?: string; idioma?: string };
export type ImagenBase = { datos: Buffer; tipo: string };

/**
 * Crea un anuncio (con hasta 3 imágenes base) y empieza a generar sus variantes en segundo plano.
 * Queda de quien lo pide; si lo pide un agente, del responsable de la marca (o de `asignarA`).
 */
export async function crearAnuncio(yo: Quien, b: Brand, d: DatosAd, imagenes: ImagenBase[] = [], asignarA?: number | null): Promise<{ id: number; tarea: number }> {
  const brief = d.brief.trim();
  const objetivo = d.objetivo as Objetivo;
  const plataformas = (Object.keys(PLATAFORMAS) as Plataforma[]).filter((p) => d.plataformas.includes(p));
  const cuantas = Math.max(1, Math.min(4, Number(d.variantes) || 2));
  const url = (d.url ?? "").trim();
  if (brief.length < 10) throw new ErrorServicio("Describe qué quieres dar a conocer (al menos una frase).");
  if (!(objetivo in OBJETIVOS)) throw new ErrorServicio("Elige el objetivo.");
  if (!plataformas.length) throw new ErrorServicio("Marca al menos una plataforma.");
  if (url && !urlPublica(url)) throw new ErrorServicio("La página de destino debe ser una dirección pública (https://…).");
  await exigirClaude();
  const archivos = imagenes.filter((f) => f.datos.length > 0).slice(0, 3);
  if (archivos.some((f) => f.datos.length > 25_000_000 || !/^image\//.test(f.tipo))) throw new ErrorServicio("Las imágenes base deben ser JPG, PNG o WebP de hasta 25 MB.");

  const nombre = (d.nombre ?? "").trim().slice(0, 80) || corta(brief, 60);
  const datos = { nombre, brief: brief.slice(0, 2000), objetivo, audiencia: (d.audiencia ?? "").trim().slice(0, 500), oferta: (d.oferta ?? "").trim().slice(0, 300), url, idioma: d.idioma === "en" ? ("en" as const) : ("es" as const), plataformas };
  const id = await crearAd(b, datos, yo, await asignadoAl(yo.id, b.id, asignarA));
  try {
    const base: string[] = [];
    for (const [i, f] of archivos.entries()) base.push(await guardarBase(id, i, f.datos));
    await run("UPDATE ads SET base_json = ? WHERE id = ?", JSON.stringify(base), id);
  } catch {
    await borrarAd(id);
    throw new ErrorServicio("No se pudieron leer las imágenes base.");
  }
  await auditar(yo, "ad_creado", String(id));
  const tarea = await lanzar({ brandId: b.id, usuarioId: yo.id, titulo: `Anuncio: ${nombre.slice(0, 50)}`, clave: `ad:${id}` }, async () => {
    const n = await generarAd(b, id, cuantas);
    return { mensaje: `${n} variante(s) listas para revisar.`, enlace: `/marcas/${b.slug}/ads/${id}`, resultado: { anuncio: id, variantes: n } };
  });
  return { id, tarea };
}

/* ---------- Editar y aprobar ---------- */

export type TextosAd = { meta?: Partial<CopyAd["meta"]>; linkedin?: Partial<CopyAd["linkedin"]>; google?: Partial<CopyAd["google"]> };

/**
 * Guarda los textos de una variante. Lo que no viene se queda como está. Con `version`, solo si nadie la cambió
 * desde entonces (409 si sí). No se puede mientras Claude trabaja el anuncio.
 */
export async function editarTextosAd(yo: Quien, b: Brand, id: number, orden: number, t: TextosAd, version?: number) {
  const ad = await adDe(b, id);
  await noOcupado(`ad:${id}`);
  const v = await varianteDe(ad, orden);
  if (version !== undefined && version !== v.version) throw new ErrorServicio(`${await ultimoCambio(id, orden)}; recarga para ver la versión actual (${v.version}) antes de guardar.`, 409);
  const actual = copyDe(v);
  const r = CopyAd.safeParse({ meta: { ...actual.meta, ...t.meta }, linkedin: { ...actual.linkedin, ...t.linkedin }, google: { ...actual.google, ...t.google } });
  if (!r.success) throw new ErrorServicio(r.error.issues[0].message);
  const copy = { ...r.data, google: { ...r.data.google, titulares: r.data.google.titulares.slice(0, 15), descripciones: r.data.google.descripciones.slice(0, 5) } };
  const u = await run("UPDATE ad_variantes SET copy_json = ?, actualizado_en = datetime('now') WHERE ad_id = ? AND orden = ? AND version = ?", JSON.stringify(copy), id, orden, v.version);
  if (u.changes !== 1) throw new ErrorServicio(`${await ultimoCambio(id, orden)}; recarga para ver la versión actual antes de guardar.`, 409);
  await auditar(yo, "ad_textos", `${id}:${orden}`);
}

/**
 * Aprueba el anuncio (o lo regresa a borrador). Con `versiones` ({ orden: versión }), solo si cada variante sigue en
 * la versión que se revisó: así se aprueba exactamente lo que se vio (409 si alguna cambió).
 */
export async function aprobarAnuncio(yo: Quien, b: Brand, id: number, aprobar: boolean, versiones?: Record<string, number>) {
  const ad = await adDe(b, id);
  await noOcupado(`ad:${id}`);
  if (aprobar) {
    if (ad.estado !== "borrador") throw new ErrorServicio(ad.estado === "aprobado" ? "El anuncio ya está aprobado." : "Solo se aprueba un anuncio en borrador.", 409);
    let firma: string | null = null;
    if (versiones) {
      const vs = await variantesDe(id);
      for (const v of vs) {
        const pedida = versiones[String(v.orden)];
        if (pedida === undefined) throw new ErrorServicio(`versiones: falta la versión de la variante ${v.orden}.`);
        if (pedida !== v.version) throw new ErrorServicio(`${await ultimoCambio(id, v.orden)} (variante ${v.orden}); recarga para ver la versión actual (${v.version}) antes de aprobar.`, 409);
      }
      firma = vs.map((v) => `${v.orden}:${v.version}`).join(",");
    }
    const r = await run(
      `UPDATE ads SET estado = 'aprobado', aprobado_por_id = ?, aprobado_en = datetime('now','localtime'), actualizado_en = datetime('now') WHERE id = ? AND estado = 'borrador'
         AND (?::text IS NULL OR (SELECT string_agg(orden || ':' || version, ',' ORDER BY orden) FROM ad_variantes WHERE ad_id = ?) = ?::text)`,
      yo.id, id, firma, id, firma,
    );
    if (r.changes !== 1) throw new ErrorServicio("El anuncio cambió mientras lo revisabas; recarga antes de aprobar.", 409);
  } else {
    await run("UPDATE ads SET estado = 'borrador', aprobado_por_id = NULL, aprobado_en = NULL, actualizado_en = datetime('now') WHERE id = ? AND estado <> 'generando'", id);
  }
  await auditar(yo, aprobar ? "ad_aprobado" : "ad_borrador", String(id));
}

/** Asigna el anuncio a una persona (o a nadie). */
export async function asignarAnuncio(yo: Quien, b: Brand, id: number, usuarioId: number | null) {
  await adDe(b, id);
  if (usuarioId !== null && !(await esPersona(usuarioId))) throw new ErrorServicio("Solo se asigna a personas.");
  await run("UPDATE ads SET asignado_id = ? WHERE id = ?", usuarioId, id);
  await auditar(yo, "ad_asignado", `${id}:${usuarioId ?? "nadie"}`);
}

export async function eliminarAnuncio(yo: Quien, b: Brand, id: number) {
  await adDe(b, id);
  await noOcupado(`ad:${id}`);
  await borrarAd(id);
  await auditar(yo, "ad_eliminado", String(id));
}

/* ---------- Claude sobre un anuncio ---------- */

const nuevaNota = (r: { calificacion: number; observaciones: unknown[]; error?: string }) =>
  r.error ? " La revisión de calidad no se pudo hacer." : ` Nueva calificación: ${r.calificacion}/10${r.observaciones.length ? `, ${r.observaciones.length} observación(es)` : ", sin observaciones"}.`;

/** Rehace una variante con un comentario. Las demás no cambian. */
export async function corregirVarianteAd(yo: Quien, b: Brand, id: number, orden: number, comentario: string): Promise<number> {
  const ad = await adDe(b, id);
  const c = comentario.trim().slice(0, 1000);
  if (c.length < 3) throw new ErrorServicio("Escribe qué quieres que cambie.");
  await exigirClaude();
  await varianteDe(ad, orden);
  await noOcupado(`ad:${id}`);
  return await conOcupado(() =>
    lanzar({ brandId: b.id, usuarioId: yo.id, titulo: `Corregir variante ${orden}: ${ad.nombre.slice(0, 40)}`, clave: `ad:${id}` }, async () => {
      const que = await corregirVariante(b, id, orden, c);
      await auditar(yo, "ad_corregido", `${id}:${orden}`);
      const rev = await revisarVariante(b, id, orden, false);
      return { mensaje: `${que}${nuevaNota(rev)}`, enlace: `/marcas/${b.slug}/ads/${id}?v=${orden}`, resultado: { anuncio: id, variante: orden, calificacion: rev.error ? null : rev.calificacion } };
    }),
  );
}

/** Revisa la calidad de una variante (solo propone; no cambia nada). */
export async function revisarVarianteAd(yo: Quien, b: Brand, id: number, orden: number): Promise<number> {
  const ad = await adDe(b, id);
  await exigirClaude();
  await varianteDe(ad, orden);
  await noOcupado(`ad:${id}`);
  return await conOcupado(() =>
    lanzar({ brandId: b.id, usuarioId: yo.id, titulo: `Revisar variante ${orden}: ${ad.nombre.slice(0, 40)}`, clave: `ad:${id}` }, async () => {
      const r = await revisarVariante(b, id, orden, false);
      if (r.error) throw new Error(r.error);
      return { mensaje: `Calificación ${r.calificacion}/10. ${r.observaciones.length ? `${r.observaciones.length} observación(es).` : "Sin observaciones."}`, enlace: `/marcas/${b.slug}/ads/${id}?v=${orden}`, resultado: { anuncio: id, variante: orden, calificacion: r.calificacion } };
    }),
  );
}

/** Genera variantes nuevas (reemplazan a las actuales). */
export async function regenerarAnuncio(yo: Quien, b: Brand, id: number, cuantas: number): Promise<number> {
  const ad = await adDe(b, id);
  await exigirClaude();
  await noOcupado(`ad:${id}`);
  await run("UPDATE ads SET estado = 'generando', error = NULL, aprobado_por_id = NULL, aprobado_en = NULL WHERE id = ?", id);
  await auditar(yo, "ad_regenerado", String(id));
  return await conOcupado(() =>
    lanzar({ brandId: b.id, usuarioId: yo.id, titulo: `Anuncio: ${ad.nombre.slice(0, 50)}`, clave: `ad:${id}` }, async () => {
      const n = await generarAd(b, id, Math.max(1, Math.min(4, cuantas)));
      return { mensaje: `${n} variante(s) nuevas.`, enlace: `/marcas/${b.slug}/ads/${id}`, resultado: { anuncio: id, variantes: n } };
    }),
  );
}
