import dns from "node:dns/promises";
import net from "node:net";
import { all, get, json, run } from "./db";
import { getSecret } from "./secrets";
import { sinHtml } from "./text";
import type { Autor } from "./sesion";
import { usuarioEnCurso } from "./quien";

/**
 * Fuentes de topics. Cada tipo es una función que devuelve entradas; ninguna cuenta va fija en el código.
 * - rss: cualquier blog o medio (también el RSS de marcadores de daily.dev). Gratis.
 * - dailydev: la API pública de daily.dev con el token personal de quien la conecta.
 * - x: una lista o una cuenta de X, con el Bearer Token de la app de quien la conecta. X cobra por post leído.
 * Las fuentes solo se leen cuando alguien pulsa "Leer fuentes ahora": nunca solas, para no gastar sin avisar.
 */
export type TipoFuente = "rss" | "dailydev" | "x";
export type Entrada = { guid: string; titulo: string; url: string; resumen: string };
type Fuente = { id: number; nombre: string; tipo: TipoFuente; url: string; datos_json: string };

/** Entradas nuevas que se toman de cada fuente en una lectura. */
export const POR_LECTURA = 10;
/** Referencia de X por post leído (USD). Confirma en la consola de X: el precio puede cambiar. */
export const X_USD_POR_POST = 0.005;

/* ---------- RSS ---------- */

const campo = (xml: string, tag: string) => {
  const m = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return m ? sinHtml(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")) : "";
};

export function parseFeed(xml: string): Entrada[] {
  const bloques = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) ?? [];
  return bloques
    .map((b) => {
      const enlace = campo(b, "link") || b.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1] || "";
      const titulo = campo(b, "title");
      return {
        guid: campo(b, "guid") || campo(b, "id") || enlace || titulo,
        titulo,
        url: /^https?:\/\//.test(enlace) ? enlace : "",
        resumen: (campo(b, "description") || campo(b, "summary") || campo(b, "content")).slice(0, 600),
      };
    })
    .filter((e) => e.titulo && e.guid);
}

/** Solo direcciones públicas http(s): nada de la red local. */
export function urlPublica(u: string): boolean {
  try {
    const { protocol, hostname } = new URL(u);
    if (protocol !== "http:" && protocol !== "https:") return false;
    return !/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/i.test(hostname) && hostname.includes(".");
  } catch {
    return false;
  }
}

/** IP de red privada, local o reservada (IPv4 e IPv6). */
function ipPrivada(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const x = ip.toLowerCase();
  if (x.startsWith("::ffff:")) return ipPrivada(x.slice(7));
  return x === "::" || x === "::1" || x.startsWith("fc") || x.startsWith("fd") || x.startsWith("fe80");
}

/**
 * Comprueba que el nombre del sitio apunte a internet y no a la red interna (la base, Dokploy, otros
 * contenedores). Se revisa en cada salto de una redirección.
 */
async function destinoPublico(url: string) {
  if (!urlPublica(url)) throw new Error("La dirección no es pública.");
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
  const ips = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true }).catch(() => [])).map((r) => r.address);
  if (!ips.length) throw new Error("No se encontró el sitio.");
  if (ips.some(ipPrivada)) throw new Error("La dirección no es pública.");
}

export async function bajar(url: string, maxBytes = 2_000_000): Promise<string> {
  let actual = url;
  for (let saltos = 0; saltos < 5; saltos++) {
    await destinoPublico(actual);
    const res = await fetch(actual, { signal: AbortSignal.timeout(12_000), headers: { "User-Agent": "Mozilla/5.0 (compatible; feed-reader)", Accept: "*/*" }, redirect: "manual" });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      actual = new URL(res.headers.get("location")!, actual).href;
      continue;
    }
    if (!res.ok) throw new Error(`El sitio respondió ${res.status}.`);
    return (await res.text()).slice(0, maxBytes);
  }
  throw new Error("El sitio redirige demasiadas veces.");
}

async function leerRss(f: Fuente): Promise<Entrada[]> {
  const entradas = parseFeed(await bajar(f.url));
  if (!entradas.length) throw new Error("No se encontraron entradas; revisa que la dirección sea un RSS.");
  return entradas;
}

/* ---------- daily.dev ---------- */

export const DAILYDEV = { bookmarks: "Mis marcadores", foryou: "Mi feed Para ti", popular: "Populares" } as const;

/** "bookmarks" | "foryou" | "popular" | "tag/<nombre>" → ruta de la API. */
function rutaDailydev(ref: string): string | null {
  if (ref === "bookmarks") return "bookmarks/";
  if (ref === "foryou") return "feeds/foryou";
  if (ref === "popular") return "feeds/popular";
  const tag = ref.match(/^tag\/([a-z0-9.+#-]{1,40})$/i)?.[1];
  return tag ? `feeds/tag/${encodeURIComponent(tag.toLowerCase())}` : null;
}

async function leerDailydev(f: Fuente): Promise<Entrada[]> {
  const token = await getSecret("dailydev_token");
  if (!token) throw new Error("Falta el token de daily.dev. Agrégalo en Ajustes.");
  const ruta = rutaDailydev(f.url);
  if (!ruta) throw new Error("Fuente de daily.dev no reconocida.");
  const res = await fetch(`https://api.daily.dev/public/v1/${ruta}?limit=20`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
  if (res.status === 401 || res.status === 403) throw new Error("daily.dev no aceptó el token. Revísalo en Ajustes.");
  if (res.status === 429) throw new Error("daily.dev pidió esperar: se acabó la cuota de solicitudes (las cuentas gratis tienen 200 cada 30 días).");
  if (!res.ok) throw new Error(`daily.dev respondió ${res.status}.`);
  const r = (await res.json()) as { data?: { id: string; title?: string; url?: string; summary?: string; commentsPermalink?: string }[] };
  return (r.data ?? []).filter((p) => p.title).map((p) => ({ guid: `dailydev:${p.id}`, titulo: p.title!, url: p.url || p.commentsPermalink || "", resumen: (p.summary ?? "").slice(0, 600) }));
}

/* ---------- X ---------- */

/** Acepta el enlace de una lista, su número, un @usuario o el enlace de un perfil → "lista/<id>" | "cuenta/<usuario>". */
export function refDeX(valor: string): string | null {
  const v = valor.trim();
  const lista = v.match(/(?:lists\/|^lista\/|^)(\d{5,25})\/?$/)?.[1];
  if (lista) return `lista/${lista}`;
  const usuario = v.match(/^(?:https?:\/\/(?:www\.)?(?:x|twitter)\.com\/|cuenta\/|@)?([A-Za-z0-9_]{1,15})\/?$/)?.[1];
  return usuario ? `cuenta/${usuario}` : null;
}

type XPosts = { data?: { id: string; text: string; author_id?: string; note_tweet?: { text?: string } }[]; includes?: { users?: { id: string; username: string }[] } };

async function x<T>(ruta: string, params: Record<string, string>): Promise<T> {
  const token = await getSecret("x_bearer");
  if (!token) throw new Error("Falta el Bearer Token de X. Agrégalo en Ajustes.");
  const res = await fetch(`https://api.x.com/2/${ruta}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
  if (res.status === 401) throw new Error("X no aceptó el Bearer Token. Revísalo en Ajustes.");
  if (res.status === 402 || res.status === 403) throw new Error("X rechazó la lectura: revisa que tu app tenga créditos y acceso a este recurso.");
  if (res.status === 404) throw new Error("X no encontró esa lista o cuenta (puede ser privada).");
  if (res.status === 429) throw new Error("X pidió esperar por exceso de solicitudes.");
  if (!res.ok) throw new Error(`X respondió ${res.status}.`);
  return (await res.json()) as T;
}

async function leerX(f: Fuente): Promise<Entrada[]> {
  const datos = json<{ userId?: string; sinceId?: string }>(f.datos_json, {});
  const comunes = { "tweet.fields": "note_tweet", expansions: "author_id", "user.fields": "username" };
  let r: XPosts;
  const lista = f.url.match(/^lista\/(\d+)$/)?.[1];
  const cuenta = f.url.match(/^cuenta\/([A-Za-z0-9_]+)$/)?.[1];
  if (lista) {
    r = await x<XPosts>(`lists/${lista}/tweets`, { ...comunes, max_results: String(POR_LECTURA) });
  } else if (cuenta) {
    // El número de la cuenta se pregunta una sola vez y se guarda.
    if (!datos.userId) {
      datos.userId = (await x<{ data?: { id: string } }>(`users/by/username/${cuenta}`, {})).data?.id;
      if (!datos.userId) throw new Error("X no encontró esa cuenta.");
      await run("UPDATE sources SET datos_json = ? WHERE id = ?", JSON.stringify(datos), f.id);
    }
    // since_id: solo se piden (y se pagan) los posts posteriores al último que ya se leyó.
    r = await x<XPosts>(`users/${datos.userId}/tweets`, { ...comunes, max_results: String(POR_LECTURA), exclude: "retweets,replies", ...(datos.sinceId ? { since_id: datos.sinceId } : {}) });
    const masNuevo = r.data?.map((p) => p.id).sort((a, b) => (BigInt(a) > BigInt(b) ? -1 : 1))[0];
    if (masNuevo) await run("UPDATE sources SET datos_json = ? WHERE id = ?", JSON.stringify({ ...datos, sinceId: masNuevo }), f.id);
  } else {
    throw new Error("Fuente de X no reconocida.");
  }
  const usuarios = new Map((r.includes?.users ?? []).map((u) => [u.id, u.username]));
  return (r.data ?? []).map((p) => {
    const texto = (p.note_tweet?.text || p.text).trim();
    const autor = usuarios.get(p.author_id ?? "") ?? cuenta ?? "i";
    const linea = texto.split("\n")[0];
    return { guid: `x:${p.id}`, titulo: linea.length > 140 ? `${linea.slice(0, 139)}…` : linea, url: `https://x.com/${autor}/status/${p.id}`, resumen: `@${autor} en X: ${texto}`.slice(0, 1500) };
  });
}

/* ---------- Lectura ---------- */

const LECTORES: Record<TipoFuente, (f: Fuente) => Promise<Entrada[]>> = { rss: leerRss, dailydev: leerDailydev, x: leerX };

/**
 * Lo más reciente de las fuentes sin costo (RSS y daily.dev), sin crear topics: sirve para cruzarlo
 * con lo que se encuentra fuera. X no se lee aquí porque cada lectura se cobra.
 */
export async function recientes(brandId: number, porFuente = 6): Promise<{ fuente: string; titulo: string; url: string; resumen: string }[]> {
  const fuentes = await all<Fuente>("SELECT id, nombre, tipo, url, datos_json FROM sources WHERE brand_id = ? AND activa = 1 AND tipo <> 'x' ORDER BY id LIMIT 12", brandId);
  const listas = await Promise.all(
    fuentes.map(async (f) => {
      try {
        return (await LECTORES[f.tipo](f)).slice(0, porFuente).map((e) => ({ fuente: f.nombre, titulo: e.titulo, url: e.url, resumen: e.resumen.slice(0, 300) }));
      } catch {
        return [];
      }
    }),
  );
  return listas.flat();
}

/** Busca el RSS de un sitio: el que anuncia su portada o las direcciones más comunes. */
export async function rssDe(sitio: string): Promise<string | null> {
  let origen: string;
  try {
    origen = new URL(sitio).origin;
  } catch {
    return null;
  }
  const candidatos: string[] = [];
  try {
    const html = await bajar(origen, 400_000);
    for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
      if (!/rel=["']?alternate/i.test(m[0]) || !/type=["']?application\/(rss|atom)\+xml/i.test(m[0])) continue;
      const href = m[0].match(/href=["']([^"']+)["']/i)?.[1];
      if (href) candidatos.push(new URL(href.replace(/&amp;/g, "&"), origen).href);
    }
  } catch {
    /* sin portada: se prueban las direcciones comunes */
  }
  candidatos.push(`${origen}/feed`, `${origen}/rss.xml`, `${origen}/feed.xml`);
  for (const c of candidatos.slice(0, 4)) {
    try {
      if (parseFeed(await bajar(c, 600_000)).length) return c;
    } catch {
      /* siguiente */
    }
  }
  return null;
}

/** Lee las fuentes activas de una marca (o solo una) y agrega como topics las entradas nuevas. */
export async function leerFuentes(brandId: number, soloId?: number, quien?: Autor): Promise<{ nuevos: number; errores: string[] }> {
  const fuentes = (await all<Fuente>("SELECT id, nombre, tipo, url, datos_json FROM sources WHERE brand_id = ? AND activa = 1 ORDER BY id",brandId)).filter((f) => !soloId || f.id === soloId);
  let nuevos = 0;
  const errores: string[] = [];
  for (const f of fuentes) {
    try {
      const lector = LECTORES[f.tipo];
      if (!lector) throw new Error("Tipo de fuente no reconocido.");
      for (const e of (await lector(f)).slice(0, POR_LECTURA)) {
        if (await get("SELECT 1 FROM topics WHERE brand_id = ? AND guid = ?", brandId, e.guid)) continue;
        await run("INSERT INTO topics (brand_id, titulo, notas, tipo, source_id, url, guid, creado_por, creado_por_id) VALUES (?, ?, ?, 'actualidad', ?, ?, ?, ?, ?)", brandId, e.titulo.slice(0, 200), e.resumen, f.id, e.url, e.guid, f.nombre, quien?.id ?? usuarioEnCurso());
        nuevos++;
      }
      await run("UPDATE sources SET ultima_lectura = datetime('now'), ultimo_error = NULL WHERE id = ?", f.id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await run("UPDATE sources SET ultima_lectura = datetime('now'), ultimo_error = ? WHERE id = ?", msg, f.id);
      errores.push(`${f.nombre}: ${msg}`);
    }
  }
  return { nuevos, errores };
}

/** Texto del artículo de un topic, para que Claude redacte desde la fuente y no de memoria. */
export async function leerArticulo(url: string): Promise<string> {
  // Los posts de X no se pueden leer así; su texto ya viene en las notas del topic.
  if (/^https?:\/\/(www\.)?(x|twitter)\.com\//i.test(url)) return "";
  try {
    return sinHtml(await bajar(url)).slice(0, 7000);
  } catch {
    return "";
  }
}
