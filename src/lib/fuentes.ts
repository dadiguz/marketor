import { all, get, run } from "./db";
import { sinHtml } from "./text";

/**
 * Fuentes de topics. Por ahora RSS/Atom: cualquier blog, medio o el RSS de marcadores de daily.dev.
 * Cada tipo de fuente es una función que devuelve entradas; ninguna va fija en el código.
 */
export type Entrada = { guid: string; titulo: string; url: string; resumen: string };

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

export async function bajar(url: string, maxBytes = 2_000_000): Promise<string> {
  if (!urlPublica(url)) throw new Error("La dirección no es pública.");
  const res = await fetch(url, { signal: AbortSignal.timeout(12_000), headers: { "User-Agent": "Mozilla/5.0 (compatible; feed-reader)", Accept: "*/*" }, redirect: "follow" });
  if (!res.ok) throw new Error(`El sitio respondió ${res.status}.`);
  return (await res.text()).slice(0, maxBytes);
}

/** Lee las fuentes activas de una marca y agrega como topics las entradas nuevas (las 10 más recientes de cada una). */
export async function leerFuentes(brandId: number): Promise<{ nuevos: number; errores: string[] }> {
  const fuentes = all<{ id: number; nombre: string; url: string }>("SELECT id, nombre, url FROM sources WHERE brand_id = ? AND activa = 1", brandId);
  let nuevos = 0;
  const errores: string[] = [];
  for (const f of fuentes) {
    try {
      const entradas = parseFeed(await bajar(f.url)).slice(0, 10);
      if (!entradas.length) throw new Error("No se encontraron entradas; revisa que la dirección sea un RSS.");
      for (const e of entradas) {
        if (get("SELECT 1 FROM topics WHERE brand_id = ? AND guid = ?", brandId, e.guid)) continue;
        run("INSERT INTO topics (brand_id, titulo, notas, tipo, source_id, url, guid, creado_por) VALUES (?, ?, ?, 'actualidad', ?, ?, ?, ?)", brandId, e.titulo.slice(0, 200), e.resumen, f.id, e.url, e.guid, f.nombre);
        nuevos++;
      }
      run("UPDATE sources SET ultima_lectura = datetime('now'), ultimo_error = NULL WHERE id = ?", f.id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      run("UPDATE sources SET ultima_lectura = datetime('now'), ultimo_error = ? WHERE id = ?", msg, f.id);
      errores.push(`${f.nombre}: ${msg}`);
    }
  }
  return { nuevos, errores };
}

/** Texto del artículo de un topic, para que Claude redacte desde la fuente y no de memoria. */
export async function leerArticulo(url: string): Promise<string> {
  try {
    return sinHtml(await bajar(url)).slice(0, 7000);
  } catch {
    return "";
  }
}
