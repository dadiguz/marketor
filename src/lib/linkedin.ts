import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { z } from "zod";
import { all, get, insert, json, run } from "./db";
import { carpetaPost } from "./paths";
import { deleteSecret, dondeSecreto, getSecret, setSecret } from "./secrets";
import type { Post } from "./posts";
import { lectura, type Lectura, type Publicado } from "./lectura";

/**
 * LinkedIn con la app de desarrollador de cada quien: OAuth de tres pasos (Conectar LinkedIn → LinkedIn →
 * /api/linkedin/callback) y la Posts API REST para publicar. Cada cuenta es un perfil (urn:li:person) o una
 * página de empresa (urn:li:organization). Los tokens viven cifrados en kv (secreto:cuenta:<id>); en la base
 * queda el nombre, la foto y cuándo vence el token.
 */

/** Versión de la API REST (YYYYMM). LinkedIn mantiene cada versión al menos un año. */
const VERSION = () => (/^\d{6}$/.test(process.env.LINKEDIN_VERSION ?? "") ? process.env.LINKEDIN_VERSION! : "202611");
/** Solo para pruebas con un servidor falso: fuera de producción se puede cambiar la dirección de la API. */
const base = (variable: string, real: string) => (process.env.NODE_ENV !== "production" && process.env[variable] ? process.env[variable]!.replace(/\/$/, "") : real);
const API = () => base("LINKEDIN_API_BASE", "https://api.linkedin.com");
const OAUTH = () => base("LINKEDIN_OAUTH_BASE", "https://www.linkedin.com/oauth/v2");
export const AUTORIZAR = "https://www.linkedin.com/oauth/v2/authorization";

export const SCOPES_PERFIL = ["openid", "profile", "w_member_social"];
export const SCOPES_PAGINAS = ["r_organization_admin", "w_organization_social"];

const DIA = 86_400_000;
/** Con 7 días o menos, la cuenta avisa (o se renueva sola si hay refresh token). */
export const AVISO_DIAS = 7;

/** Error de LinkedIn con el estado HTTP (404: ya no existe). */
export class LinkedInError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

const RECONECTA = "Reconecta LinkedIn en Cuentas.";

type ErrorLinkedIn = { message?: string; status?: number; serviceErrorCode?: number; code?: string; error?: string; error_description?: string };

/** Mensaje en palabras del usuario para los errores de LinkedIn. */
function explicar(status: number, e: ErrorLinkedIn | null): string {
  const base = e?.message || e?.error_description || e?.error || `LinkedIn respondió ${status}`;
  if (status === 401 || e?.serviceErrorCode === 65600 || e?.serviceErrorCode === 65601) return `El token de LinkedIn venció o fue revocado. ${RECONECTA}`;
  if (status === 403) return `LinkedIn no dio permiso para esto: falta un permiso en la conexión o no administras la página. ${RECONECTA} (${base})`;
  if (status === 429) return "LinkedIn pidió esperar por exceso de solicitudes. Intenta más tarde.";
  if (status === 422 && /duplicate/i.test(base)) return "LinkedIn rechazó el post porque es igual a uno que ya está publicado.";
  if (status === 426 || (status === 400 && /version/i.test(base))) return `LinkedIn no acepta la versión de la API ${VERSION()}. Actualiza Marketor o define LINKEDIN_VERSION. (${base})`;
  return `${base} (HTTP ${status})`;
}

type Opciones = { metodo?: "GET" | "POST" | "PUT" | "DELETE"; token?: string; cuerpo?: unknown; rest?: boolean; datos?: Uint8Array; tipo?: string; form?: Record<string, string> };

/** Llama a LinkedIn. Devuelve el JSON (o null si no hay cuerpo) y los encabezados. */
async function llamar<T>(url: string, o: Opciones = {}): Promise<{ json: T; headers: Headers }> {
  const headers: Record<string, string> = {};
  if (o.token) headers.Authorization = `Bearer ${o.token}`;
  if (o.rest) {
    headers["LinkedIn-Version"] = VERSION();
    headers["X-Restli-Protocol-Version"] = "2.0.0";
    if (o.metodo === "DELETE") headers["X-RestLi-Method"] = "DELETE";
  }
  let body: BodyInit | undefined;
  if (o.form) {
    body = new URLSearchParams(o.form);
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  } else if (o.datos) {
    body = new Blob([o.datos as Uint8Array<ArrayBuffer>]);
    headers["Content-Type"] = o.tipo ?? "application/octet-stream";
  } else if (o.cuerpo !== undefined) {
    body = JSON.stringify(o.cuerpo);
    headers["Content-Type"] = "application/json";
  }
  let res: Response;
  try {
    res = await fetch(url, { method: o.metodo ?? (body ? "POST" : "GET"), headers, body, signal: AbortSignal.timeout(120_000) });
  } catch {
    throw new LinkedInError("No hubo conexión con LinkedIn.");
  }
  const texto = await res.text().catch(() => "");
  let datos: unknown = null;
  try {
    datos = texto ? JSON.parse(texto) : null;
  } catch {
    datos = null;
  }
  if (!res.ok) throw new LinkedInError(explicar(res.status, datos as ErrorLinkedIn | null), res.status);
  return { json: datos as T, headers: res.headers };
}

const rest = (ruta: string) => `${API()}/rest/${ruta.replace(/^\//, "")}`;

/* ---------- Credenciales de la app ---------- */

export type Credenciales = { clientId: string; clientSecret: string };

export async function credenciales(): Promise<Credenciales | null> {
  const [clientId, clientSecret] = await Promise.all([getSecret("linkedin_client_id"), getSecret("linkedin_client_secret")]);
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** Para mostrar en pantalla: el Client ID (no es secreto) y de dónde salen. */
export async function estadoCredenciales(): Promise<{ clientId: string | null; secreto: boolean; entorno: boolean }> {
  const [clientId, clientSecret] = await Promise.all([getSecret("linkedin_client_id"), getSecret("linkedin_client_secret")]);
  return { clientId, secreto: !!clientSecret, entorno: dondeSecreto("linkedin_client_id") === "entorno" || dondeSecreto("linkedin_client_secret") === "entorno" };
}

export async function guardarCredenciales(c: Credenciales) {
  await setSecret("linkedin_client_id", c.clientId);
  await setSecret("linkedin_client_secret", c.clientSecret);
}

export async function borrarCredenciales() {
  await deleteSecret("linkedin_client_id");
  await deleteSecret("linkedin_client_secret");
}

/* ---------- OAuth ---------- */

/** Origen público de la app: AUTH_URL si está, si no el de la petición (detrás de un proxy, sus encabezados). */
export function origenApp(h: Headers): string {
  const env = process.env.AUTH_URL;
  if (env) {
    try {
      return new URL(env).origin;
    } catch {
      /* AUTH_URL inválida: se usa la petición */
    }
  }
  const host = h.get("x-forwarded-host")?.split(",")[0].trim() || h.get("host") || "localhost";
  const proto = h.get("x-forwarded-proto")?.split(",")[0].trim() || (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

/** La URL de redirección que hay que registrar en la app de LinkedIn. */
export const redireccionDe = (h: Headers) => `${origenApp(h)}/api/linkedin/callback`;

export function urlAutorizacion(c: { clientId: string; redirectUri: string; state: string; paginas: boolean }): string {
  const u = new URL(AUTORIZAR);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", c.clientId);
  u.searchParams.set("redirect_uri", c.redirectUri);
  u.searchParams.set("state", c.state);
  u.searchParams.set("scope", [...SCOPES_PERFIL, ...(c.paginas ? SCOPES_PAGINAS : [])].join(" "));
  return u.toString();
}

/** Estado del OAuth guardado en una cookie firmada: el state aleatorio, a dónde vuelve y quién lo pidió. */
export type EstadoOAuth = { state: string; redirectUri: string; paginas: boolean; uid: number; creado: number };
export const COOKIE_OAUTH = "marketor_linkedin_oauth";

const llaveFirma = () => crypto.createHash("sha256").update(`linkedin-oauth:${process.env.AUTH_SECRET || process.env.APP_SECRET || ""}`).digest();

export function firmarEstado(e: Omit<EstadoOAuth, "state" | "creado">): { valor: string; state: string } {
  const state = crypto.randomBytes(24).toString("base64url");
  const datos = Buffer.from(JSON.stringify({ ...e, state, creado: Date.now() } satisfies EstadoOAuth)).toString("base64url");
  const firma = crypto.createHmac("sha256", llaveFirma()).update(datos).digest("base64url");
  return { valor: `${datos}.${firma}`, state };
}

/** El estado de la cookie si la firma es buena, el state coincide y no pasaron más de 10 minutos. */
export function leerEstado(cookie: string | undefined, state: string | null): EstadoOAuth | null {
  if (!cookie || !state) return null;
  const [datos, firma] = cookie.split(".");
  if (!datos || !firma) return null;
  const esperada = crypto.createHmac("sha256", llaveFirma()).update(datos).digest();
  const dada = Buffer.from(firma, "base64url");
  if (dada.length !== esperada.length || !crypto.timingSafeEqual(dada, esperada)) return null;
  let e: EstadoOAuth;
  try {
    e = JSON.parse(Buffer.from(datos, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const a = Buffer.from(e.state ?? ""), b = Buffer.from(state);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (Date.now() - e.creado > 10 * 60_000) return null;
  return e;
}

type RespuestaToken = { access_token: string; expires_in: number; refresh_token?: string; refresh_token_expires_in?: number; scope?: string };

const SecretoLinkedIn = z.object({
  autor: z.string(),
  accessToken: z.string(),
  venceEn: z.number(),
  refreshToken: z.string().nullable(),
  refreshVenceEn: z.number().nullable(),
  scopes: z.string(),
});
export type SecretoLinkedIn = z.infer<typeof SecretoLinkedIn>;
export type Token = Omit<SecretoLinkedIn, "autor">;

const aToken = (r: RespuestaToken, previo?: Token): Token => ({
  accessToken: r.access_token,
  venceEn: Date.now() + (r.expires_in || 60 * 86_400) * 1000,
  refreshToken: r.refresh_token ?? previo?.refreshToken ?? null,
  refreshVenceEn: r.refresh_token_expires_in ? Date.now() + r.refresh_token_expires_in * 1000 : (previo?.refreshVenceEn ?? null),
  scopes: r.scope ?? previo?.scopes ?? "",
});

/** Cambia el code del callback por el token (y el refresh token, si la app lo tiene). */
export async function canjearCodigo(code: string, redirectUri: string): Promise<Token> {
  const c = await credenciales();
  if (!c) throw new LinkedInError("Falta el Client ID o el Client Secret de LinkedIn.");
  const { json: r } = await llamar<RespuestaToken>(`${OAUTH()}/accessToken`, {
    form: { grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: c.clientId, client_secret: c.clientSecret },
  });
  if (!r?.access_token) throw new LinkedInError("LinkedIn no devolvió un token.");
  return aToken(r);
}

export type Perfil = { sub: string; nombre: string; foto: string | null };

export async function perfilDe(token: string): Promise<Perfil> {
  const { json: r } = await llamar<{ sub: string; name?: string; given_name?: string; family_name?: string; picture?: string }>(`${API()}/v2/userinfo`, { token });
  if (!r?.sub) throw new LinkedInError("LinkedIn no devolvió el perfil.");
  return { sub: r.sub, nombre: r.name || [r.given_name, r.family_name].filter(Boolean).join(" ") || "Perfil de LinkedIn", foto: r.picture ?? null };
}

export type PaginaLinkedIn = { id: string; nombre: string };

/** Páginas de empresa donde la persona es ADMINISTRATOR (pide r_organization_admin). */
export async function paginasAdmin(token: string): Promise<PaginaLinkedIn[]> {
  const { json: r } = await llamar<{ elements?: { organization?: string; organizationTarget?: string }[] }>(
    rest("organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED&count=100"),
    { token, rest: true },
  );
  const ids = [...new Set((r?.elements ?? []).map((e) => (e.organization ?? e.organizationTarget ?? "").split(":").pop()!).filter((x) => /^\d+$/.test(x)))];
  const out: PaginaLinkedIn[] = [];
  for (const id of ids.slice(0, 50)) {
    let nombre = `Página ${id}`;
    try {
      nombre = (await llamar<{ localizedName?: string }>(rest(`organizations/${id}`), { token, rest: true })).json?.localizedName || nombre;
    } catch {
      /* sin nombre: queda el id */
    }
    out.push({ id, nombre });
  }
  return out;
}

const fechaDb = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");

/** Guarda el perfil y las páginas como cuentas (una por cada una), con el mismo token. Devuelve los ids. */
export async function crearCuentasLinkedIn(t: Token, perfil: Perfil, paginas: PaginaLinkedIn[], creadoPorId: number | null): Promise<number[]> {
  const filas = [
    { externo: `urn:li:person:${perfil.sub}`, nombre: perfil.nombre, tipo: "persona", foto: perfil.foto },
    ...paginas.map((p) => ({ externo: `urn:li:organization:${p.id}`, nombre: p.nombre, tipo: "organizacion", foto: null })),
  ];
  const ids: number[] = [];
  for (const f of filas) {
    const id = await insert(
      `INSERT INTO cuentas (proveedor, externo_id, nombre, tipo, foto, vence_en, renovable_hasta, creado_por_id) VALUES ('linkedin', ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (proveedor, externo_id) DO UPDATE SET nombre = excluded.nombre, tipo = excluded.tipo, foto = COALESCE(excluded.foto, cuentas.foto),
         vence_en = excluded.vence_en, renovable_hasta = excluded.renovable_hasta, ultimo_error = NULL, conectado_en = datetime('now')`,
      f.externo, f.nombre, f.tipo, f.foto, fechaDb(t.venceEn), t.refreshToken && t.refreshVenceEn ? fechaDb(t.refreshVenceEn) : null, creadoPorId,
    );
    await setSecret(`cuenta:${id}`, JSON.stringify({ ...t, autor: f.externo } satisfies SecretoLinkedIn));
    ids.push(id);
  }
  return ids;
}

async function secreto(cuentaId: number): Promise<SecretoLinkedIn> {
  const raw = await getSecret(`cuenta:${cuentaId}`);
  let s: ReturnType<typeof SecretoLinkedIn.safeParse> | null = null;
  try {
    s = raw ? SecretoLinkedIn.safeParse(JSON.parse(raw)) : null;
  } catch {
    s = null;
  }
  if (!s?.success) throw new LinkedInError(`Los tokens de esta cuenta no están guardados. ${RECONECTA}`);
  return s.data;
}

/**
 * Renueva el token con el refresh token. Las cuentas que comparten ese refresh token (el perfil y sus páginas)
 * quedan con el token nuevo.
 */
async function renovar(cuentaId: number, s: SecretoLinkedIn): Promise<SecretoLinkedIn> {
  if (!s.refreshToken || (s.refreshVenceEn && s.refreshVenceEn < Date.now())) throw new LinkedInError(`El token de LinkedIn venció. ${RECONECTA}`);
  const c = await credenciales();
  if (!c) throw new LinkedInError("Faltan el Client ID y el Client Secret de LinkedIn para renovar el token.");
  const { json: r } = await llamar<RespuestaToken>(`${OAUTH()}/accessToken`, {
    form: { grant_type: "refresh_token", refresh_token: s.refreshToken, client_id: c.clientId, client_secret: c.clientSecret },
  });
  const t = aToken(r, s);
  const hermanas = await all<{ id: number }>("SELECT id FROM cuentas WHERE proveedor = 'linkedin'");
  for (const h of hermanas) {
    let otro: SecretoLinkedIn | null = null;
    try {
      otro = h.id === cuentaId ? s : await secreto(h.id);
    } catch {
      continue;
    }
    if (otro.refreshToken !== s.refreshToken) continue;
    await setSecret(`cuenta:${h.id}`, JSON.stringify({ ...t, autor: otro.autor } satisfies SecretoLinkedIn));
    await run("UPDATE cuentas SET vence_en = ?, renovable_hasta = ?, ultimo_error = NULL WHERE id = ?", fechaDb(t.venceEn), t.refreshVenceEn ? fechaDb(t.refreshVenceEn) : null, h.id);
  }
  return { ...t, autor: s.autor };
}

/** El token listo para usar: si faltan 7 días o menos y hay refresh token, se renueva solo. */
async function tokenVigente(cuentaId: number): Promise<SecretoLinkedIn> {
  const s = await secreto(cuentaId);
  const falta = s.venceEn - Date.now();
  if (falta <= AVISO_DIAS * DIA && s.refreshToken) {
    try {
      return await renovar(cuentaId, s);
    } catch (e) {
      if (falta <= 60_000) throw e;
      return s;
    }
  }
  if (falta <= 60_000) throw new LinkedInError(`El token de LinkedIn venció. ${RECONECTA}`);
  return s;
}

/** Renueva a tiempo los tokens que se pueden renovar (lo llama el agendador, a lo más una vez por hora). */
export async function renovarTokens() {
  const g = globalThis as unknown as { __marketorRenovoLinkedIn?: number };
  if (g.__marketorRenovoLinkedIn && Date.now() - g.__marketorRenovoLinkedIn < 3_600_000) return;
  g.__marketorRenovoLinkedIn = Date.now();
  const cuentas = await all<{ id: number }>(
    "SELECT id FROM cuentas WHERE proveedor = 'linkedin' AND renovable_hasta IS NOT NULL AND renovable_hasta > datetime('now') AND vence_en < datetime('now', '+7 days')",
  );
  for (const c of cuentas) {
    try {
      await tokenVigente(c.id);
    } catch (e) {
      await run("UPDATE cuentas SET ultimo_error = ? WHERE id = ?", e instanceof Error ? e.message : String(e), c.id);
    }
  }
}

/** Comprueba que el token sirve y, si es una página, que la persona sigue siendo administradora. */
export async function probarCuentaLinkedIn(id: number): Promise<string | null> {
  try {
    const s = await tokenVigente(id);
    await perfilDe(s.accessToken);
    if (s.autor.startsWith("urn:li:organization:")) {
      const org = s.autor.split(":").pop()!;
      if (!(await paginasAdmin(s.accessToken)).some((p) => p.id === org)) throw new LinkedInError("Ya no administras esta página de empresa en LinkedIn.");
    }
    await run("UPDATE cuentas SET ultimo_error = NULL WHERE id = ?", id);
    return null;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await run("UPDATE cuentas SET ultimo_error = ? WHERE id = ?", msg, id);
    return msg;
  }
}

/* ---------- La marca y su cuenta ---------- */

export type ConexionLinkedIn = { cuentaId: number; nombre: string; autor: string; tipo: "persona" | "organizacion"; venceEn: string | null; renovableHasta: string | null; auto: { linkedin: boolean } };

export async function conexionLinkedIn(brandId: number): Promise<ConexionLinkedIn | null> {
  const r = await get<{ cuenta_id: number; nombre: string; externo_id: string; tipo: string | null; vence_en: string | null; renovable_hasta: string | null; auto_json: string }>(
    `SELECT bc.cuenta_id, c.nombre, c.externo_id, c.tipo, c.vence_en, c.renovable_hasta, bc.auto_json
     FROM brand_cuentas bc JOIN cuentas c ON c.id = bc.cuenta_id WHERE bc.brand_id = ? AND bc.proveedor = 'linkedin'`,
    brandId,
  );
  if (!r) return null;
  const a = json<{ linkedin?: boolean }>(r.auto_json, {});
  return {
    cuentaId: r.cuenta_id, nombre: r.nombre, autor: r.externo_id, tipo: r.tipo === "organizacion" ? "organizacion" : "persona",
    venceEn: r.vence_en, renovableHasta: r.renovable_hasta, auto: { linkedin: !!a.linkedin },
  };
}

export async function guardarAutoLinkedIn(brandId: number, auto: { linkedin: boolean }) {
  await run("UPDATE brand_cuentas SET auto_json = ? WHERE brand_id = ? AND proveedor = 'linkedin'", JSON.stringify(auto), brandId);
}

/** Días que le quedan al token, redondeados hacia arriba (0 si vence hoy, -1 si ya venció), o null si no se sabe. */
export function diasRestantes(venceEn: string | null): number | null {
  if (!venceEn) return null;
  const ms = Date.parse(`${venceEn.replace(" ", "T")}Z`) - Date.now();
  if (Number.isNaN(ms)) return null;
  return ms < 0 ? -1 : Math.ceil(ms / DIA) - (ms < DIA ? 1 : 0);
}

/** ¿Se renueva sola? Hay refresh token vigente. */
export const seRenueva = (renovableHasta: string | null) => (diasRestantes(renovableHasta) ?? -1) > 0;

/* ---------- Texto ---------- */

/**
 * El campo commentary usa el formato "little text": \ | { } @ [ ] ( ) < > # * _ ~ son reservados y van
 * escapados con \. Los hashtags (#palabra) se dejan tal cual para que LinkedIn los enlace.
 */
export function textoLinkedIn(s: string): string {
  const hashtags: string[] = [];
  const conMarcas = s.replace(/(^|[^\p{L}\p{N}_&#])#([\p{L}\p{N}_]*\p{L}[\p{L}\p{N}_]*)/gu, (_, antes: string, tag: string) => {
    hashtags.push(`#${tag}`);
    return `${antes}\u0000${hashtags.length - 1}\u0000`;
  });
  return conMarcas
    .replace(/[\\|{}@[\]()<>#*_~]/g, (c) => `\\${c}`)
    .replace(/\u0000(\d+)\u0000/g, (_, i: string) => hashtags[Number(i)]);
}

/* ---------- Publicar ---------- */

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Registra la subida (imagen o documento), sube los bytes y devuelve el urn. */
async function subir(tipo: "images" | "documents", token: string, autor: string, datos: Buffer): Promise<string> {
  const { json: r } = await llamar<{ value?: { uploadUrl?: string; image?: string; document?: string } }>(rest(`${tipo}?action=initializeUpload`), {
    token, rest: true, cuerpo: { initializeUploadRequest: { owner: autor } },
  });
  const urn = tipo === "images" ? r?.value?.image : r?.value?.document;
  if (!r?.value?.uploadUrl || !urn) throw new LinkedInError(`LinkedIn no preparó la subida ${tipo === "images" ? "de la imagen" : "del PDF"}.`);
  await llamar(r.value.uploadUrl, { metodo: "PUT", token, datos: new Uint8Array(datos), tipo: tipo === "images" ? "image/jpeg" : "application/pdf" });
  return urn;
}

/** Espera a que LinkedIn termine de procesar lo subido (a lo más ~1 minuto; si no responde, se intenta publicar igual). */
async function disponible(tipo: "images" | "documents", token: string, urn: string) {
  for (let i = 0; i < 30; i++) {
    let estado: string | undefined;
    try {
      estado = (await llamar<{ status?: string }>(rest(`${tipo}/${encodeURIComponent(urn)}`), { token, rest: true })).json?.status;
    } catch {
      return;
    }
    if (!estado || estado === "AVAILABLE") return;
    if (estado === "PROCESSING_FAILED") throw new LinkedInError(tipo === "documents" ? "LinkedIn no pudo procesar el PDF del carrusel (máximo 100 MB y 300 páginas)." : "LinkedIn no pudo procesar una imagen.");
    await esperar(2000);
  }
}

export type ContenidoLinkedIn = { texto: string; titulo: string; pdf: Buffer | null; imagenes: Buffer[] };

/** Lo que sale del paquete del post: el PDF del carrusel si existe; si no, las imágenes. */
export function contenidoDe(p: Post): ContenidoLinkedIn {
  const dir = carpetaPost(p.id);
  const pdf = path.join(dir, "carrusel.pdf");
  const imagenes = Array.from({ length: p.imagenes }, (_, i) => path.join(dir, `${i + 1}.jpg`)).filter((f) => fs.existsSync(f));
  return {
    texto: p.copy,
    titulo: p.titulo,
    pdf: fs.existsSync(pdf) ? fs.readFileSync(pdf) : null,
    imagenes: fs.existsSync(pdf) ? [] : imagenes.map((f) => fs.readFileSync(f)),
  };
}

/**
 * Publica con la Posts API y devuelve el enlace. Con PDF: documento con título (se ve como carrusel). Con
 * imágenes: una sola o MultiImage (2 a 20). Sin nada: solo texto.
 */
export async function publicarContenido(s: Pick<SecretoLinkedIn, "autor" | "accessToken">, c: ContenidoLinkedIn): Promise<Publicado> {
  const commentary = textoLinkedIn(c.texto.trim());
  if (commentary.length > 3000) throw new LinkedInError("El texto pasa de 3,000 caracteres, el máximo de LinkedIn.");
  const alt = (c.titulo || "Imagen del post").slice(0, 120);
  let content: Record<string, unknown> | undefined;
  if (c.pdf) {
    const doc = await subir("documents", s.accessToken, s.autor, c.pdf);
    await disponible("documents", s.accessToken, doc);
    content = { media: { title: (c.titulo || "Carrusel").slice(0, 200), id: doc } };
  } else if (c.imagenes.length) {
    const urns: string[] = [];
    for (const img of c.imagenes.slice(0, 20)) urns.push(await subir("images", s.accessToken, s.autor, img));
    for (const u of urns) await disponible("images", s.accessToken, u);
    content = urns.length === 1 ? { media: { id: urns[0], altText: alt } } : { multiImage: { images: urns.map((id, i) => ({ id, altText: `${alt} (${i + 1})` })) } };
  }
  const { json: r, headers } = await llamar<{ id?: string } | null>(rest("posts"), {
    token: s.accessToken, rest: true,
    cuerpo: {
      author: s.autor,
      commentary,
      visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      ...(content ? { content } : {}),
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    },
  });
  const urn = headers.get("x-restli-id") || headers.get("x-linkedin-id") || r?.id;
  return urn ? { enlace: `https://www.linkedin.com/feed/update/${urn}`, externoId: urn } : { enlace: "", externoId: null };
}

/** Publica el post en la cuenta de LinkedIn de su marca y devuelve el enlace y el urn del post. */
export async function publicarEnLinkedIn(_slug: string, p: Post): Promise<Publicado> {
  const c = await conexionLinkedIn(p.brand_id);
  if (!c) throw new LinkedInError("Esta marca no tiene una cuenta de LinkedIn asignada.");
  const s = await tokenVigente(c.cuentaId);
  return await publicarContenido(s, contenidoDe(p));
}

/* ---------- Lo publicado: borrarlo y sus estadísticas ---------- */

/** El urn del post a partir del enlace (…/feed/update/urn:li:share:123). */
export const urnDeEnlace = (enlace: string | null) => enlace?.match(/urn:li:(?:share|ugcPost|activity):\d+/)?.[0] ?? null;

async function tokenDeMarca(brandId: number): Promise<SecretoLinkedIn> {
  const c = await conexionLinkedIn(brandId);
  if (!c) throw new LinkedInError("Esta marca no tiene una cuenta de LinkedIn asignada.");
  return tokenVigente(c.cuentaId);
}

/** Borra el post con la Posts API. "no_existia" si LinkedIn dice que ya no está (404). */
export async function borrarEnLinkedIn(p: Pick<Post, "brand_id">, urn: string): Promise<"borrado" | "no_existia"> {
  const s = await tokenDeMarca(p.brand_id);
  try {
    await llamar(rest(`posts/${encodeURIComponent(urn)}`), { metodo: "DELETE", token: s.accessToken, rest: true });
    return "borrado";
  } catch (e) {
    if (e instanceof LinkedInError && (e.status === 404 || e.status === 410)) return "no_existia";
    throw e;
  }
}

export const SIN_ESTADISTICAS_PERFIL = "LinkedIn no da estadísticas de perfiles personales.";

type EstadisticasShare = { uniqueImpressionsCount?: number; impressionCount?: number; clickCount?: number; likeCount?: number; commentCount?: number; shareCount?: number };

/**
 * Estadísticas del post. Solo en páginas de empresa (organizationalEntityShareStatistics, con r_organization_admin);
 * de un perfil personal LinkedIn no da estadísticas.
 */
export async function resultadosLinkedIn(p: Pick<Post, "brand_id">, urn: string): Promise<Lectura> {
  const c = await conexionLinkedIn(p.brand_id);
  if (!c) throw new LinkedInError("Esta marca no tiene una cuenta de LinkedIn asignada.");
  if (c.tipo !== "organizacion") return lectura({}, { avisos: [SIN_ESTADISTICAS_PERFIL] });
  const s = await tokenVigente(c.cuentaId);
  const lista = urn.startsWith("urn:li:ugcPost:") ? "ugcPosts" : "shares";
  const { json: r } = await llamar<{ elements?: { totalShareStatistics?: EstadisticasShare }[] }>(
    rest(`organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${encodeURIComponent(c.autor)}&${lista}=List(${encodeURIComponent(urn)})`),
    { token: s.accessToken, rest: true },
  );
  const t = r?.elements?.[0]?.totalShareStatistics;
  if (!t) return lectura({}, { avisos: ["LinkedIn todavía no tiene estadísticas de este post."] });
  const metricas = Object.fromEntries(Object.entries(t).filter(([, v]) => typeof v === "number")) as Record<string, number>;
  return lectura(
    { reacciones: t.likeCount, comentarios: t.commentCount, compartidos: t.shareCount, alcance: t.uniqueImpressionsCount, vistas: t.impressionCount, clics: t.clickCount },
    { metricas },
  );
}
