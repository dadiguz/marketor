import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { get, insert, json, run } from "./db";
import { carpetaPost } from "./paths";
import { readSettings } from "./profile";
import { getSecret, setSecret } from "./secrets";
import { borrarTemporales, subirTemporal } from "./almacen";
import type { Post } from "./posts";
import { lectura, type Lectura, type Publicado } from "./lectura";

/**
 * Facebook e Instagram por la Graph API de Meta, con la app de Meta de cada quien.
 * Conexión sin redirección: el dueño pega un token de usuario del Explorador de la Graph API; aquí se
 * cambia por uno de larga duración y de ahí sale el token de la página, que es el que publica.
 * Los tokens viven en el llavero; en la base solo queda el nombre de la página y de la cuenta.
 */
/** Solo para pruebas con un servidor falso: fuera de producción, META_GRAPH_BASE cambia la dirección de la Graph API. */
const baseGraph = () => (process.env.NODE_ENV !== "production" && process.env.META_GRAPH_BASE ? process.env.META_GRAPH_BASE.replace(/\/$/, "") : "https://graph.facebook.com");
const graph = async (ruta: string) => `${baseGraph()}/${(await readSettings()).metaVersion}/${ruta.replace(/^\//, "")}`;

/** Error de Meta con su código (190 token, 10 y 200–299 permisos, 100 parámetro u objeto…) y el estado HTTP. */
export class MetaError extends Error {
  constructor(message: string, public code?: number, public subcode?: number, public status?: number) {
    super(message);
  }
}

/** Falta un permiso (read_insights, instagram_manage_insights…). */
const esPermiso = (e: unknown) => e instanceof MetaError && (e.code === 10 || (e.code !== undefined && e.code >= 200 && e.code < 300));
/** El objeto no existe (o no se puede cargar): 404, o el código 100 con subcódigo 33. */
const noExiste = (e: unknown) => e instanceof MetaError && (e.status === 404 || (e.code === 100 && e.subcode === 33) || e.code === 803);

type ErrorMeta = { message?: string; code?: number; error_subcode?: number; error_user_title?: string; error_user_msg?: string };

/** Mensaje en palabras del usuario para los errores más comunes de Meta. */
function explicar(e: ErrorMeta): string {
  const base = e.error_user_msg || e.message || "Error desconocido";
  if (e.code === 190) return "El token de Meta venció o fue revocado. Vuelve a conectar la cuenta en “Marca y redes”.";
  if (e.code === 10 || e.code === 200 || (e.code ?? 0) >= 200 && (e.code ?? 0) < 300) return `A la conexión le falta un permiso para hacer esto. Vuelve a conectar marcando todos los permisos. (${base})`;
  if (e.code === 4 || e.code === 17 || e.code === 32 || e.code === 613) return "Meta pidió esperar por exceso de solicitudes. Intenta más tarde.";
  if (e.code === 9004 || e.error_subcode === 2207052) return `Instagram no pudo descargar la imagen desde el almacenamiento público. (${base})`;
  return `${base}${e.code ? ` (código ${e.code})` : ""}`;
}

async function llamar<T>(ruta: string, opts: { metodo?: "GET" | "POST" | "DELETE"; params?: Record<string, string>; form?: FormData } = {}): Promise<T> {
  const url = new URL(await graph(ruta));
  let body: BodyInit | undefined;
  if (opts.form) {
    for (const [k, v] of Object.entries(opts.params ?? {})) opts.form.append(k, v);
    body = opts.form;
  } else if (opts.metodo === "POST") {
    body = new URLSearchParams(opts.params);
  } else {
    for (const [k, v] of Object.entries(opts.params ?? {})) url.searchParams.set(k, v);
  }
  let res: Response;
  try {
    res = await fetch(url, { method: opts.metodo ?? "GET", body, signal: AbortSignal.timeout(60_000) });
  } catch {
    throw new MetaError("No hubo conexión con Meta.");
  }
  const json = (await res.json().catch(() => null)) as { error?: ErrorMeta } | null;
  if (!res.ok || !json || json.error) {
    const e = json?.error ?? { message: `Meta respondió ${res.status}` };
    throw new MetaError(explicar(e), e.code, e.error_subcode, res.status);
  }
  return json as T;
}

/* ---------- Conexión ---------- */

const Secreto = z.object({ appId: z.string(), appSecret: z.string(), userToken: z.string(), pageId: z.string(), pageToken: z.string(), igId: z.string().nullable() });
type Secreto = z.infer<typeof Secreto>;

export type Pagina = { id: string; nombre: string; token: string; igId: string | null; igUsuario: string | null };
export type Conexion = { cuentaId: number; pagina: string; paginaId: string; igUsuario: string | null; auto: { facebook: boolean; instagram: boolean }; conectadoEn: string };

/** Cambia el token corto por uno de larga duración y lista las páginas que administra. */
export async function paginasDe(appId: string, appSecret: string, tokenCorto: string): Promise<{ userToken: string; paginas: Pagina[] }> {
  const largo = await llamar<{ access_token: string }>("oauth/access_token", { params: { grant_type: "fb_exchange_token", client_id: appId, client_secret: appSecret, fb_exchange_token: tokenCorto } });
  const r = await llamar<{ data: { id: string; name: string; access_token?: string }[] }>("me/accounts", { params: { fields: "id,name,access_token", limit: "100", access_token: largo.access_token } });
  const paginas: Pagina[] = [];
  for (const p of r.data.filter((x) => x.access_token).slice(0, 50)) {
    // La cuenta de Instagram se pregunta página por página: si falla (sin permiso o sin cuenta), la página queda solo con Facebook.
    let ig: { id: string; username?: string } | undefined;
    try {
      ig = (await llamar<{ instagram_business_account?: { id: string; username?: string } }>(p.id, { params: { fields: "instagram_business_account{id,username}", access_token: p.access_token! } })).instagram_business_account;
    } catch {
      /* sin Instagram */
    }
    paginas.push({ id: p.id, nombre: p.name, token: p.access_token!, igId: ig?.id ?? null, igUsuario: ig ? (ig.username ?? ig.id) : null });
  }
  return { userToken: largo.access_token, paginas };
}

/**
 * Guarda como cuentas todas las páginas que administra el token (una cuenta por página, con su
 * Instagram). Si la página ya estaba, se actualizan sus tokens. Devuelve los ids.
 */
export async function crearCuentas(c: { appId: string; appSecret: string; userToken: string }, paginas: Pagina[], creadoPorId: number | null): Promise<number[]> {
  const ids: number[] = [];
  for (const p of paginas) {
    const id = await insert(
      `INSERT INTO cuentas (proveedor, externo_id, nombre, ig_usuario, tipo, creado_por_id) VALUES ('meta', ?, ?, ?, 'pagina', ?)
       ON CONFLICT (proveedor, externo_id) DO UPDATE SET nombre = excluded.nombre, ig_usuario = excluded.ig_usuario, ultimo_error = NULL, conectado_en = datetime('now')`,
      p.id, p.nombre, p.igUsuario, creadoPorId,
    );
    await setSecret(`cuenta:${id}`, JSON.stringify({ ...c, pageId: p.id, pageToken: p.token, igId: p.igId } satisfies Secreto));
    ids.push(id);
  }
  return ids;
}

export async function conexionDe(brandId: number): Promise<Conexion | null> {
  const r = await get<{ cuenta_id: number; nombre: string; externo_id: string; ig_usuario: string | null; auto_json: string; conectado_en: string }>(
    "SELECT bc.cuenta_id, c.nombre, c.externo_id, c.ig_usuario, bc.auto_json, c.conectado_en FROM brand_cuentas bc JOIN cuentas c ON c.id = bc.cuenta_id WHERE bc.brand_id = ? AND bc.proveedor = 'meta'",
    brandId,
  );
  if (!r) return null;
  const a = json<Partial<Conexion["auto"]>>(r.auto_json, {});
  return { cuentaId: r.cuenta_id, pagina: r.nombre, paginaId: r.externo_id, igUsuario: r.ig_usuario, auto: { facebook: !!a.facebook, instagram: !!a.instagram && !!r.ig_usuario }, conectadoEn: r.conectado_en };
}

export async function guardarAuto(brandId: number, auto: Conexion["auto"]) {
  await run("UPDATE brand_cuentas SET auto_json = ? WHERE brand_id = ? AND proveedor = 'meta'", JSON.stringify(auto), brandId);
}

async function secreto(cuentaId: number): Promise<Secreto> {
  const raw = await getSecret(`cuenta:${cuentaId}`);
  const s = raw ? Secreto.safeParse(JSON.parse(raw)) : null;
  if (!s?.success) throw new MetaError("Los tokens de esta cuenta no están guardados. Vuelve a conectarla en “Cuentas”.");
  return s.data;
}

/** Comprueba que el token de la página sigue sirviendo; guarda el error si no. */
export async function probarCuentaMeta(id: number): Promise<string | null> {
  try {
    const s = await secreto(id);
    await llamar(s.pageId, { params: { fields: "id,name", access_token: s.pageToken } });
    await run("UPDATE cuentas SET ultimo_error = NULL WHERE id = ?", id);
    return null;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await run("UPDATE cuentas SET ultimo_error = ? WHERE id = ?", msg, id);
    return msg;
  }
}

/** ¿Se puede publicar en Facebook o Instagram con lo conectado? */
export const puedePublicarMeta = (c: Conexion | null, red: string) => !!c && (red === "facebook" || (red === "instagram" && !!c.igUsuario));

/* ---------- Publicar ---------- */

function imagenes(p: Post): string[] {
  const dir = carpetaPost(p.id);
  const fs_ = Array.from({ length: p.imagenes }, (_, i) => path.join(dir, `${i + 1}.jpg`)).filter((f) => fs.existsSync(f));
  if (!fs_.length) throw new MetaError("El post no tiene imágenes. Ábrelo y guárdalo para generarlas.");
  return fs_;
}

async function publicarFacebook(s: Secreto, p: Post): Promise<Publicado> {
  const fotos = imagenes(p);
  const foto = async (archivo: string, extra: Record<string, string>) => {
    const form = new FormData();
    form.append("source", new Blob([new Uint8Array(fs.readFileSync(archivo))], { type: "image/jpeg" }), path.basename(archivo));
    return await llamar<{ id: string; post_id?: string }>(`${s.pageId}/photos`, { metodo: "POST", form, params: { ...extra, access_token: s.pageToken } });
  };
  let postId: string;
  if (fotos.length === 1) {
    const r = await foto(fotos[0], { caption: p.copy });
    postId = r.post_id ?? r.id;
  } else {
    // Varias fotos: se suben sin publicar y se adjuntan a una sola publicación.
    const ids: string[] = [];
    for (const f of fotos) ids.push((await foto(f, { published: "false" })).id);
    const params: Record<string, string> = { message: p.copy, access_token: s.pageToken };
    ids.forEach((id, i) => (params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id })));
    postId = (await llamar<{ id: string }>(`${s.pageId}/feed`, { metodo: "POST", params })).id;
  }
  try {
    const enlace = (await llamar<{ permalink_url?: string }>(postId, { params: { fields: "permalink_url", access_token: s.pageToken } })).permalink_url ?? `https://www.facebook.com/${postId}`;
    return { enlace, externoId: postId };
  } catch {
    return { enlace: `https://www.facebook.com/${postId}`, externoId: postId };
  }
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Espera a que Instagram termine de procesar un contenedor. */
async function listo(id: string, token: string) {
  for (let i = 0; i < 30; i++) {
    const r = await llamar<{ status_code?: string }>(id, { params: { fields: "status_code", access_token: token } });
    if (r.status_code === "FINISHED" || r.status_code === "PUBLISHED") return;
    if (r.status_code === "ERROR" || r.status_code === "EXPIRED") throw new MetaError("Instagram no pudo procesar la imagen. Revisa que sea JPEG y que el almacenamiento sea público.");
    await esperar(2000);
  }
  throw new MetaError("Instagram tardó demasiado en procesar la imagen.");
}

async function publicarInstagram(s: Secreto, p: Post): Promise<Publicado> {
  if (!s.igId) throw new MetaError("La página conectada no tiene una cuenta de Instagram vinculada.");
  if (p.copy.length > 2200) throw new MetaError("El texto pasa de 2,200 caracteres, el máximo de Instagram.");
  const fotos = imagenes(p).slice(0, 20);
  const urls: string[] = [];
  try {
    for (const f of fotos) urls.push(await subirTemporal(fs.readFileSync(f), `${p.id}-${path.basename(f)}`));
    let contenedor: string;
    if (urls.length === 1) {
      contenedor = (await llamar<{ id: string }>(`${s.igId}/media`, { metodo: "POST", params: { image_url: urls[0], caption: p.copy, access_token: s.pageToken } })).id;
    } else {
      const hijos: string[] = [];
      for (const u of urls) {
        const h = (await llamar<{ id: string }>(`${s.igId}/media`, { metodo: "POST", params: { image_url: u, is_carousel_item: "true", access_token: s.pageToken } })).id;
        await listo(h, s.pageToken);
        hijos.push(h);
      }
      contenedor = (await llamar<{ id: string }>(`${s.igId}/media`, { metodo: "POST", params: { media_type: "CAROUSEL", children: hijos.join(","), caption: p.copy, access_token: s.pageToken } })).id;
    }
    await listo(contenedor, s.pageToken);
    const media = (await llamar<{ id: string }>(`${s.igId}/media_publish`, { metodo: "POST", params: { creation_id: contenedor, access_token: s.pageToken } })).id;
    try {
      return { enlace: (await llamar<{ permalink?: string }>(media, { params: { fields: "permalink", access_token: s.pageToken } })).permalink ?? "", externoId: media };
    } catch {
      return { enlace: "", externoId: media };
    }
  } finally {
    await borrarTemporales(urls);
  }
}

/** Publica el post en su red y devuelve el enlace a la publicación y el id del objeto publicado. */
export async function publicarEnMeta(_slug: string, p: Post): Promise<Publicado> {
  const c = await conexionDe(p.brand_id);
  if (!c) throw new MetaError("Esta marca no tiene una cuenta de Facebook e Instagram asignada.");
  const s = await secreto(c.cuentaId);
  if (p.red === "facebook") return await publicarFacebook(s, p);
  if (p.red === "instagram") return await publicarInstagram(s, p);
  throw new MetaError("Esta red todavía no tiene publicación automática.");
}

/* ---------- Lo publicado: su id, borrarlo y sus estadísticas ---------- */

async function secretoDeMarca(brandId: number): Promise<Secreto> {
  const c = await conexionDe(brandId);
  if (!c) throw new MetaError("Esta marca no tiene una cuenta de Facebook e Instagram asignada.");
  return secreto(c.cuentaId);
}

/** El enlace sin protocolo, www, consulta ni diagonal final, para comparar enlaces. */
const normal = (u: string) => u.split(/[?#]/)[0].replace(/^https?:\/\/(www\.|m\.|web\.)?/i, "").replace(/\/+$/, "").toLowerCase();

/** Recorre hasta 300 publicaciones recientes de la página o de la cuenta de Instagram buscando la del enlace. */
async function buscarEnLista(ruta: string, campo: "permalink_url" | "permalink", token: string, enlace: string): Promise<string | null> {
  const objetivo = normal(enlace);
  let after: string | undefined;
  for (let i = 0; i < 3; i++) {
    const r = await llamar<{ data?: { id: string; permalink_url?: string; permalink?: string }[]; paging?: { cursors?: { after?: string }; next?: string } }>(ruta, {
      params: { fields: `id,${campo}`, limit: "100", access_token: token, ...(after ? { after } : {}) },
    });
    const hallado = (r.data ?? []).find((x) => x[campo] && normal(x[campo]!) === objetivo);
    if (hallado) return hallado.id;
    after = r.paging?.next ? r.paging.cursors?.after : undefined;
    if (!after) return null;
  }
  return null;
}

/**
 * El id del objeto publicado a partir del enlace, para lo que se publicó antes de guardar el id. En Facebook sale del
 * enlace cuando lo trae (o de la foto, su publicación); si no (enlaces pfbid), y en Instagram siempre, se busca el
 * enlace entre lo publicado recientemente. Null si no aparece.
 */
export async function buscarExternoMeta(p: Pick<Post, "brand_id" | "red" | "enlace">): Promise<string | null> {
  if (!p.enlace) return null;
  const s = await secretoDeMarca(p.brand_id);
  if (p.red === "instagram") return s.igId ? buscarEnLista(`${s.igId}/media`, "permalink", s.pageToken, p.enlace) : null;
  if (p.red !== "facebook") return null;
  const e = p.enlace;
  const directo = e.match(/facebook\.com\/(\d+_\d+)/)?.[1];
  if (directo) return directo;
  const story = e.match(/story_fbid=(\d+)/)?.[1];
  if (story) return `${e.match(/[?&]id=(\d+)/)?.[1] ?? s.pageId}_${story}`;
  const post = e.match(/\/posts\/(\d+)/)?.[1];
  if (post) return `${s.pageId}_${post}`;
  const foto = e.match(/[?&]fbid=(\d+)/)?.[1] ?? e.match(/\/photos\/(?:[^/?#]+\/)*(\d+)\/?(?:[?#]|$)/)?.[1];
  if (foto) {
    try {
      return (await llamar<{ page_story_id?: string }>(foto, { params: { fields: "page_story_id", access_token: s.pageToken } })).page_story_id ?? foto;
    } catch {
      return foto;
    }
  }
  return buscarEnLista(`${s.pageId}/published_posts`, "permalink_url", s.pageToken, e);
}

/**
 * Borra la publicación con el token de la página. "no_existia" si la red dice que ya no está. Si Meta no lo deja
 * borrar y la publicación sigue ahí, lanza el error (en Instagram, con el aviso de borrarlo en la app).
 */
export async function borrarEnMeta(p: Pick<Post, "brand_id" | "red">, externoId: string): Promise<"borrado" | "no_existia"> {
  const s = await secretoDeMarca(p.brand_id);
  try {
    await llamar<{ success?: boolean }>(externoId, { metodo: "DELETE", params: { access_token: s.pageToken } });
    return "borrado";
  } catch (e) {
    if (e instanceof MetaError && e.status === 404) return "no_existia";
    // ¿Sigue ahí? Si ya no existe, quedó borrada (por ejemplo, alguien la borró en la red).
    try {
      await llamar(externoId, { params: { fields: "id", access_token: s.pageToken } });
    } catch (e2) {
      if (noExiste(e2)) return "no_existia";
      throw e;
    }
    if (p.red === "instagram" && !esPermiso(e) && !(e instanceof MetaError && e.code === 190)) {
      throw new MetaError(`Instagram no permite borrarlo desde fuera: bórralo en la app.${e instanceof Error ? ` (${e.message})` : ""}`, (e as MetaError).code, (e as MetaError).subcode, (e as MetaError).status);
    }
    throw e;
  }
}

type Insight = { name: string; values?: { value?: unknown }[]; total_value?: { value?: unknown } };

/**
 * Métricas de /insights. Pide todas juntas; si Meta rechaza alguna (deprecada o que no aplica a ese tipo de
 * publicación), las pide una por una y omite las que fallan. Sin el permiso de insights no falla: lo avisa.
 */
async function insights(id: string, token: string, metricas: string[]): Promise<{ valores: Record<string, number>; sinPermiso: boolean; omitidas: string[] }> {
  const valores: Record<string, number> = {};
  const omitidas: string[] = [];
  const leer = async (ms: string[]) => {
    const r = await llamar<{ data?: Insight[] }>(`${id}/insights`, { params: { metric: ms.join(","), access_token: token } });
    for (const d of r.data ?? []) {
      const v = d.total_value?.value ?? d.values?.[0]?.value;
      if (typeof v === "number") valores[d.name] = v;
    }
  };
  try {
    await leer(metricas);
  } catch (e) {
    if (esPermiso(e)) return { valores, sinPermiso: true, omitidas: metricas };
    if (!(e instanceof MetaError) || e.code !== 100 || noExiste(e)) throw e;
    for (const m of metricas) {
      try {
        await leer([m]);
      } catch (e2) {
        if (esPermiso(e2)) return { valores, sinPermiso: true, omitidas: metricas.filter((x) => !(x in valores)) };
        if (!(e2 instanceof MetaError) || e2.code !== 100) throw e2;
        omitidas.push(m);
      }
    }
  }
  for (const m of metricas) if (!(m in valores) && !omitidas.includes(m)) omitidas.push(m);
  return { valores, sinPermiso: false, omitidas };
}

export const AVISO_READ_INSIGHTS = "Alcance: requiere el permiso read_insights; reconecta la cuenta pidiéndolo.";
export const AVISO_IG_INSIGHTS = "Alcance: requiere el permiso instagram_manage_insights; reconecta la cuenta pidiéndolo.";

async function resultadosFacebook(s: Secreto, id: string): Promise<Lectura> {
  type Base = { reactions?: { summary?: { total_count?: number } }; comments?: { summary?: { total_count?: number } }; shares?: { count?: number } };
  const conteos = "reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)";
  let base: Base;
  let conShares = true;
  try {
    base = await llamar<Base>(id, { params: { fields: `${conteos},shares`, access_token: s.pageToken } });
  } catch (e) {
    // Una foto no tiene "shares": se lee sin ese campo.
    if (!(e instanceof MetaError) || e.code !== 100 || noExiste(e)) throw e;
    base = await llamar<Base>(id, { params: { fields: conteos, access_token: s.pageToken } });
    conShares = false;
  }
  // Métricas vigentes (desde 2025 Meta cambió impresiones por vistas); si no están, las anteriores.
  const ins = await insights(id, s.pageToken, ["post_total_media_view_unique", "post_media_view", "post_clicks"]);
  const omitidas = [...ins.omitidas];
  if (!ins.sinPermiso && (ins.valores.post_total_media_view_unique === undefined || ins.valores.post_media_view === undefined)) {
    const viejas = await insights(id, s.pageToken, ["post_impressions_unique", "post_impressions"]).catch(() => null);
    if (viejas) {
      Object.assign(ins.valores, viejas.valores);
      omitidas.push(...viejas.omitidas);
    }
  }
  const v = ins.valores;
  return lectura(
    {
      reacciones: base.reactions?.summary?.total_count,
      comentarios: base.comments?.summary?.total_count,
      // Sin compartidos, Meta no manda el campo "shares".
      compartidos: base.shares?.count ?? (conShares ? 0 : null),
      alcance: v.post_total_media_view_unique ?? v.post_impressions_unique,
      vistas: v.post_media_view ?? v.post_impressions,
      clics: v.post_clicks,
    },
    { avisos: ins.sinPermiso ? [AVISO_READ_INSIGHTS] : [], metricas: v, omitidas: [...new Set(omitidas)].filter((m) => !(m in v)) },
  );
}

async function resultadosInstagram(s: Secreto, id: string): Promise<Lectura> {
  const base = await llamar<{ like_count?: number; comments_count?: number }>(id, { params: { fields: "like_count,comments_count,permalink", access_token: s.pageToken } });
  const ins = await insights(id, s.pageToken, ["reach", "views", "saved", "shares", "total_interactions"]);
  const v = ins.valores;
  return lectura(
    { reacciones: base.like_count, comentarios: base.comments_count, compartidos: v.shares, guardados: v.saved, alcance: v.reach, vistas: v.views, interacciones: v.total_interactions },
    { avisos: ins.sinPermiso ? [AVISO_IG_INSIGHTS] : [], metricas: v, omitidas: ins.omitidas },
  );
}

/** Lee las estadísticas de la publicación. */
export async function resultadosMeta(p: Pick<Post, "brand_id" | "red">, externoId: string): Promise<Lectura> {
  const s = await secretoDeMarca(p.brand_id);
  try {
    return p.red === "instagram" ? await resultadosInstagram(s, externoId) : await resultadosFacebook(s, externoId);
  } catch (e) {
    if (noExiste(e)) throw new MetaError(`La publicación ya no existe en ${p.red === "instagram" ? "Instagram" : "Facebook"} (o el token no la puede leer).`, 100, 33, 404);
    throw e;
  }
}

/**
 * Permisos que tiene el token de la cuenta: con debug_token sobre el token de la página (los mismos que dio la
 * persona) y, si no se puede, con /me/permissions del token de usuario. Null si no se pudo saber.
 */
export async function permisosMeta(cuentaId: number): Promise<string[] | null> {
  const s = await secreto(cuentaId);
  try {
    const r = await llamar<{ data?: { scopes?: string[] } }>("debug_token", { params: { input_token: s.pageToken, access_token: `${s.appId}|${s.appSecret}` } });
    if (Array.isArray(r.data?.scopes)) return r.data.scopes;
  } catch {
    /* se intenta con el token de usuario */
  }
  try {
    const r = await llamar<{ data?: { permission: string; status: string }[] }>("me/permissions", { params: { access_token: s.userToken } });
    return (r.data ?? []).filter((x) => x.status === "granted").map((x) => x.permission);
  } catch {
    return null;
  }
}
