import { avance } from "./avance";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { getSecret } from "./secrets";
import { extract } from "./llm";
import { carpetaStock, CON_FOTO, type Diseno } from "./plantillas";

/**
 * Fotos libres de internet para las láminas. Dos bancos:
 * - Openverse (el buscador de Creative Commons), sin llave ni cuenta. Se limita a fotos de dominio público
 *   (CC0) de bancos de stock, que no piden atribución. Es el que se usa por defecto.
 * - Pexels, si la persona pega su llave gratuita en Ajustes: catálogo más grande y fotos verticales.
 * La foto se descarga una vez a ~/.marketor/stock y la lámina guarda "stock:<archivo>", así el post se ve
 * igual cada vez que se vuelve a generar su imagen. Se guarda el autor para mostrarlo en el post.
 */
export const hayPexels = async () => Boolean(await getSecret("pexels_key"));

type Credito = { autor: string; url: string; busqueda: string };
const creditosPath = () => path.join(carpetaStock(), "creditos.json");
export function creditos(): Record<string, Credito> {
  try {
    return JSON.parse(fs.readFileSync(creditosPath(), "utf8"));
  } catch {
    return {};
  }
}

type Foto = { id: number; photographer: string; url: string; src: { large2x?: string; large?: string; portrait?: string } };

export async function probarPexels(key: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await fetch("https://api.pexels.com/v1/search?query=office&per_page=1", { headers: { Authorization: key }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!res) return { ok: false, error: "No hubo conexión con Pexels." };
  if (res.status === 401 || res.status === 403) return { ok: false, error: "Pexels no aceptó esa llave." };
  if (!res.ok) return { ok: false, error: `Pexels respondió ${res.status}.` };
  return { ok: true };
}

type Candidata = { archivo: string; src: string; autor: string; url: string };
const HOSTS = /^https:\/\/(images\.pexels\.com|cdn\.stocksnap\.io|images\.rawpixel\.com)\//;

async function dePexels(key: string, busqueda: string): Promise<Candidata[]> {
  const res = await fetch(`https://api.pexels.com/v1/search?${new URLSearchParams({ query: busqueda, per_page: "15", orientation: "portrait" })}`, { headers: { Authorization: key }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) return [];
  return (((await res.json()) as { photos?: Foto[] }).photos ?? []).map((f) => ({ archivo: `pexels-${f.id}.jpg`, src: f.src.large2x ?? f.src.large ?? f.src.portrait ?? "", autor: f.photographer, url: f.url }));
}

type Abierta = { id: string; url?: string; creator?: string; foreign_landing_url?: string; filetype?: string; source?: string };
async function deOpenverse(busqueda: string): Promise<Candidata[]> {
  const pedir = async (q: string, fuentes: string) => {
    const res = await fetch(`https://api.openverse.org/v1/images/?${new URLSearchParams({ q, license: "cc0,pdm", source: fuentes, page_size: "15", mature: "false" })}`, {
      headers: { "User-Agent": "social-post-planner/0.1" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return [];
    return (((await res.json()) as { results?: Abierta[] }).results ?? [])
      .filter((r) => r.url && /\.jpe?g($|\?)/i.test(r.url) && /^[a-z0-9-]+$/.test(r.id))
      .map((r) => ({ archivo: `libre-${r.id}.jpg`, src: r.url!, autor: r.creator || (r.source ?? "Openverse"), url: r.foreign_landing_url ?? "" }));
  };
  // De lo más específico a lo más general: la frase completa, sus dos primeras palabras, cada palabra sola
  // y, al final, un segundo banco. Así una búsqueda muy específica no deja la lámina sin foto.
  const palabras = busqueda.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const intentos: [string, string][] = [[busqueda, "stocksnap"]];
  if (palabras.length > 2) intentos.push([palabras.slice(0, 2).join(" "), "stocksnap"]);
  if (palabras.length > 1) for (const w of palabras) intentos.push([w, "stocksnap"]);
  intentos.push([busqueda, "stocksnap,rawpixel"]);
  for (const [q, fuentes] of intentos) {
    const r = await pedir(q, fuentes);
    if (r.length) return r;
  }
  return [];
}

const Eleccion = z.object({ elegida: z.number().describe("Número de la foto que mejor acompaña la lámina (1 es la primera). 0 si ninguna sirve.") });

/** Baja una candidata al banco local (si no estaba) y devuelve su archivo, o null si no se pudo. */
async function bajarFoto(f: Candidata, busqueda: string): Promise<string | null> {
  if (!HOSTS.test(f.src)) return null;
  const destino = path.join(carpetaStock(), f.archivo);
  if (fs.existsSync(destino)) return destino;
  const img = await fetch(f.src, { signal: AbortSignal.timeout(30_000) }).catch(() => null);
  if (!img?.ok) return null;
  try {
    await sharp(Buffer.from(await img.arrayBuffer())).resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 84 }).toFile(destino);
  } catch {
    return null;
  }
  fs.writeFileSync(creditosPath(), JSON.stringify({ ...creditos(), [f.archivo]: { autor: f.autor, url: f.url, busqueda } }, null, 2));
  return destino;
}

/**
 * Busca una foto y la guarda. `evitar`: fotos ya usadas en este post. Con `lamina` (lo que dice la
 * lámina), Claude mira hasta cuatro candidatas y elige la que sí tiene que ver; sin eso, o si no hay
 * llave, se queda con la primera. Devuelve "stock:<archivo>" o null.
 */
async function buscarFoto(key: string | null, busqueda: string, semilla: number, evitar: Set<string>, lamina = ""): Promise<string | null> {
  let fotos = key ? await dePexels(key, busqueda) : [];
  if (!fotos.length) fotos = await deOpenverse(busqueda);
  const orden = fotos.map((_, k) => fotos[(semilla + k) % fotos.length]).filter((f) => !evitar.has(`stock:${f.archivo}`));
  const listas: { archivo: string; ruta: string }[] = [];
  // Se bajan de cuatro en cuatro hasta tener candidatas: algunas direcciones del banco ya no existen.
  for (let k = 0; k < orden.length && listas.length < (lamina ? 4 : 1); k += 4) {
    const lote = await Promise.all(orden.slice(k, k + 4).map(async (f) => ({ archivo: f.archivo, ruta: await bajarFoto(f, busqueda) })));
    for (const x of lote) if (x.ruta) listas.push({ archivo: x.archivo, ruta: x.ruta });
  }
  if (!listas.length) return null;
  const candidatas = listas.slice(0, 4);
  if (lamina && candidatas.length > 1) {
    try {
      const imagenes = await Promise.all(candidatas.map(async (c) => ({ tipo: "image/jpeg" as const, base64: (await sharp(c.ruta).resize({ width: 384, height: 384, fit: "inside" }).jpeg({ quality: 70 }).toBuffer()).toString("base64") })));
      const { elegida } = await extract({
        tier: "bajo",
        paso: "elegir_foto",
        maxTokens: 300,
        schema: Eleccion,
        imagenes,
        system:
          "Eliges la foto de fondo de una lámina para redes sociales de una empresa de tecnología. Prefiere fotos nítidas, de personas trabajando o lugares de trabajo, que tengan que ver con lo que dice la lámina. Descarta fotos con texto legible (letreros, pantallas con código, documentos), fotos médicas, de comida, de naturaleza o de objetos sueltos que no vengan al caso, y fotos borrosas o mal recortadas.",
        prompt: `La lámina dice: "${lamina.slice(0, 300)}".\nSe buscó: "${busqueda}".\nHay ${candidatas.length} fotos, en orden. ¿Cuál acompaña mejor a la lámina?`,
      });
      const n = Math.round(elegida);
      if (n >= 1 && n <= candidatas.length) return `stock:${candidatas[n - 1].archivo}`;
    } catch {
      /* sin elección: se usa la primera */
    }
  }
  return `stock:${candidatas[0].archivo}`;
}

/**
 * Resuelve las láminas marcadas con foto "buscar": les pone una foto del banco según su búsqueda.
 * Si no hay resultados, la lámina queda sin foto. Devuelve el diseño listo para generar.
 */
export async function ponerFotos(d: Diseno, semilla: number): Promise<{ diseno: Diseno; sinFoto: number }> {
  const key = await getSecret("pexels_key");
  const usadas = new Set(d.laminas.map((l) => l.foto).filter((f) => f.startsWith("stock:")));
  let sinFoto = 0;
  const laminas = [];
  const total = d.laminas.filter((l) => l.foto === "buscar" && l.busqueda && CON_FOTO.includes(l.tipo)).length;
  let hechas = 0;
  for (const [i, l] of d.laminas.entries()) {
    if (l.foto !== "buscar") {
      laminas.push(l);
      continue;
    }
    let foto = "";
    if (l.busqueda && CON_FOTO.includes(l.tipo)) {
      await avance(total > 1 ? `Buscando fotos (${hechas + 1} de ${total})` : "Buscando una foto", (hechas / total) * 100);
      hechas++;
      // La semilla cambia con el post y la lámina para no repetir siempre la primera foto de una búsqueda.
      const n = crypto.createHash("sha1").update(`${semilla}:${i}:${l.busqueda}`).digest().readUInt16BE(0);
      foto = (await buscarFoto(key, l.busqueda, n, usadas, [l.titulo.replace(/\*/g, ""), l.texto, l.puntos.join(". ")].filter(Boolean).join(" — ")).catch(() => null)) ?? "";
    }
    if (foto) usadas.add(foto);
    else sinFoto++;
    laminas.push({ ...l, foto });
  }
  return { diseno: { ...d, laminas }, sinFoto };
}

/** Una foto de banco para una sola imagen (anuncios): "stock:<archivo>" o null. */
export async function fotoDeBanco(busqueda: string, semilla: number, contexto = ""): Promise<string | null> {
  const key = await getSecret("pexels_key");
  return buscarFoto(key, busqueda, semilla, new Set(), contexto).catch(() => null);
}
