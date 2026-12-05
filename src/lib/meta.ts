import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { get, run } from "./db";
import { carpetaPost } from "./paths";
import { readSettings } from "./profile";
import { deleteSecret, getSecret, setSecret } from "./secrets";
import { borrarTemporales, subirTemporal } from "./almacen";
import type { Post } from "./posts";

/**
 * Facebook e Instagram por la Graph API de Meta, con la app de Meta de cada quien.
 * Conexión sin redirección: el dueño pega un token de usuario del Explorador de la Graph API; aquí se
 * cambia por uno de larga duración y de ahí sale el token de la página, que es el que publica.
 * Los tokens viven en el llavero; en la base solo queda el nombre de la página y de la cuenta.
 */
const graph = async (ruta: string) => `https://graph.facebook.com/${(await readSettings()).metaVersion}/${ruta.replace(/^\//, "")}`;

export class MetaError extends Error {}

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

async function llamar<T>(ruta: string, opts: { metodo?: "GET" | "POST"; params?: Record<string, string>; form?: FormData } = {}): Promise<T> {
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
  if (!res.ok || !json || json.error) throw new MetaError(explicar(json?.error ?? { message: `Meta respondió ${res.status}` }));
  return json as T;
}

/* ---------- Conexión ---------- */

const Secreto = z.object({ appId: z.string(), appSecret: z.string(), userToken: z.string(), pageId: z.string(), pageToken: z.string(), igId: z.string().nullable() });
type Secreto = z.infer<typeof Secreto>;

export type Pagina = { id: string; nombre: string; token: string; igId: string | null; igUsuario: string | null };
export type Conexion = { pagina: string; paginaId: string; igUsuario: string | null; auto: { facebook: boolean; instagram: boolean }; conectadoEn: string };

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

export async function guardarConexion(brandId: number, slug: string, c: { appId: string; appSecret: string; userToken: string }, p: Pagina) {
  await setSecret(`meta:${slug}`, JSON.stringify({ ...c, pageId: p.id, pageToken: p.token, igId: p.igId } satisfies Secreto));
  // La publicación automática empieza apagada: se enciende a propósito, red por red.
  await run(
    `INSERT INTO connections (brand_id, proveedor, datos_json, auto_json) VALUES (?, 'meta', ?, '{}')
     ON CONFLICT (brand_id, proveedor) DO UPDATE SET datos_json = excluded.datos_json, conectado_en = datetime('now')`,
    brandId, JSON.stringify({ pagina: p.nombre, paginaId: p.id, igUsuario: p.igUsuario }),
  );
}

export async function conexionDe(brandId: number): Promise<Conexion|null> {
  const r = await get<{ datos_json: string; auto_json: string; conectado_en: string }>("SELECT datos_json, auto_json, conectado_en FROM connections WHERE brand_id = ? AND proveedor = 'meta'", brandId);
  if (!r) return null;
  try {
    const d = JSON.parse(r.datos_json) as { pagina: string; paginaId: string; igUsuario: string | null };
    const a = JSON.parse(r.auto_json) as Partial<Conexion["auto"]>;
    return { pagina: d.pagina, paginaId: d.paginaId, igUsuario: d.igUsuario ?? null, auto: { facebook: !!a.facebook, instagram: !!a.instagram && !!d.igUsuario }, conectadoEn: r.conectado_en };
  } catch {
    return null;
  }
}

export async function guardarAuto(brandId: number, auto: Conexion["auto"]) {
  await run("UPDATE connections SET auto_json = ? WHERE brand_id = ? AND proveedor = 'meta'", JSON.stringify(auto), brandId);
}

export async function desconectar(brandId: number, slug: string) {
  await deleteSecret(`meta:${slug}`);
  await run("DELETE FROM connections WHERE brand_id = ? AND proveedor = 'meta'", brandId);
}

async function secreto(slug: string): Promise<Secreto> {
  const raw = await getSecret(`meta:${slug}`);
  const s = raw ? Secreto.safeParse(JSON.parse(raw)) : null;
  if (!s?.success) throw new MetaError("La cuenta de Meta no está conectada en este equipo. Conéctala en “Marca y redes”.");
  return s.data;
}

/** ¿Se puede publicar en esta red con lo conectado? */
export const puedePublicar = (c: Conexion | null, red: string) => !!c && (red === "facebook" || (red === "instagram" && !!c.igUsuario));

/* ---------- Publicar ---------- */

function imagenes(p: Post): string[] {
  const dir = carpetaPost(p.id);
  const fs_ = Array.from({ length: p.imagenes }, (_, i) => path.join(dir, `${i + 1}.jpg`)).filter((f) => fs.existsSync(f));
  if (!fs_.length) throw new MetaError("El post no tiene imágenes. Ábrelo y guárdalo para generarlas.");
  return fs_;
}

async function publicarFacebook(s: Secreto, p: Post): Promise<string> {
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
    return (await llamar<{ permalink_url?: string }>(postId, { params: { fields: "permalink_url", access_token: s.pageToken } })).permalink_url ?? `https://www.facebook.com/${postId}`;
  } catch {
    return `https://www.facebook.com/${postId}`;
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

async function publicarInstagram(s: Secreto, p: Post): Promise<string> {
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
      return (await llamar<{ permalink?: string }>(media, { params: { fields: "permalink", access_token: s.pageToken } })).permalink ?? "";
    } catch {
      return "";
    }
  } finally {
    await borrarTemporales(urls);
  }
}

/** Publica el post en su red y devuelve el enlace a la publicación. */
export async function publicarEnMeta(slug: string, p: Post): Promise<string> {
  const s = await secreto(slug);
  if (p.red === "facebook") return await publicarFacebook(s, p);
  if (p.red === "instagram") return await publicarInstagram(s, p);
  throw new MetaError("Esta red todavía no tiene publicación automática.");
}
