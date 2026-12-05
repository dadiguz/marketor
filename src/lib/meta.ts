import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { all, get, insert, json, run } from "./db";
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
export type Conexion = { cuentaId: number; pagina: string; paginaId: string; igUsuario: string | null; auto: { facebook: boolean; instagram: boolean }; conectadoEn: string };
export type Cuenta = { id: number; nombre: string; externo_id: string; ig_usuario: string | null; ultimo_error: string | null; conectado_en: string; marcas: string | null; creador_nombre: string | null; creador_foto: string | null };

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
      `INSERT INTO cuentas (proveedor, externo_id, nombre, ig_usuario, creado_por_id) VALUES ('meta', ?, ?, ?, ?)
       ON CONFLICT (proveedor, externo_id) DO UPDATE SET nombre = excluded.nombre, ig_usuario = excluded.ig_usuario, ultimo_error = NULL, conectado_en = datetime('now')`,
      p.id, p.nombre, p.igUsuario, creadoPorId,
    );
    await setSecret(`cuenta:${id}`, JSON.stringify({ ...c, pageId: p.id, pageToken: p.token, igId: p.igId } satisfies Secreto));
    ids.push(id);
  }
  return ids;
}

export const listarCuentas = () =>
  all<Cuenta>(
    `SELECT c.id, c.nombre, c.externo_id, c.ig_usuario, c.ultimo_error, c.conectado_en, u.nombre AS creador_nombre, u.foto AS creador_foto,
       (SELECT group_concat(b.nombre, ', ') FROM brand_cuentas bc JOIN brands b ON b.id = bc.brand_id WHERE bc.cuenta_id = c.id) AS marcas
     FROM cuentas c LEFT JOIN usuarios u ON u.id = c.creado_por_id WHERE c.proveedor = 'meta' ORDER BY c.nombre`,
  );

/** La marca usa esta cuenta (o ninguna, con null). La publicación automática empieza apagada. */
export async function asignarCuenta(brandId: number, cuentaId: number | null) {
  if (!cuentaId) {
    await run("DELETE FROM brand_cuentas WHERE brand_id = ? AND proveedor = 'meta'", brandId);
    return;
  }
  await run(
    `INSERT INTO brand_cuentas (brand_id, proveedor, cuenta_id, auto_json) VALUES (?, 'meta', ?, '{}')
     ON CONFLICT (brand_id, proveedor) DO UPDATE SET cuenta_id = excluded.cuenta_id, auto_json = CASE WHEN brand_cuentas.cuenta_id = excluded.cuenta_id THEN brand_cuentas.auto_json ELSE '{}' END`,
    brandId, cuentaId,
  );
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

/** Quita una cuenta y sus tokens. Solo si ninguna marca la usa. */
export async function quitarCuenta(id: number): Promise<boolean> {
  if (await get("SELECT 1 FROM brand_cuentas WHERE cuenta_id = ?", id)) return false;
  await deleteSecret(`cuenta:${id}`);
  await run("DELETE FROM cuentas WHERE id = ?", id);
  return true;
}

async function secreto(cuentaId: number): Promise<Secreto> {
  const raw = await getSecret(`cuenta:${cuentaId}`);
  const s = raw ? Secreto.safeParse(JSON.parse(raw)) : null;
  if (!s?.success) throw new MetaError("Los tokens de esta cuenta no están guardados. Vuelve a conectarla en “Cuentas”.");
  return s.data;
}

/** Comprueba que el token de la página sigue sirviendo; guarda el error si no. */
export async function probarCuenta(id: number): Promise<string | null> {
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
export async function publicarEnMeta(_slug: string, p: Post): Promise<string> {
  const c = await conexionDe(p.brand_id);
  if (!c) throw new MetaError("Esta marca no tiene una cuenta de Facebook e Instagram asignada.");
  const s = await secreto(c.cuentaId);
  if (p.red === "facebook") return await publicarFacebook(s, p);
  if (p.red === "instagram") return await publicarInstagram(s, p);
  throw new MetaError("Esta red todavía no tiene publicación automática.");
}
