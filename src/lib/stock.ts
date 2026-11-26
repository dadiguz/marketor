import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import sharp from "sharp";
import { getSecret } from "./secrets";
import { carpetaStock, CON_FOTO, type Diseno } from "./plantillas";

/**
 * Fotos de banco gratuito (Pexels) para las láminas. Cada quien usa su propia llave, que es gratis.
 * La foto se descarga una vez a ~/.marketor/stock y la lámina guarda "stock:<archivo>", así el post
 * se ve igual cada vez que se vuelve a generar su imagen. La licencia de Pexels permite uso comercial
 * sin atribución; aun así se guarda el autor para mostrarlo en el post.
 */
export const hayStock = async () => Boolean(await getSecret("pexels_key"));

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

/** Busca una foto vertical y la guarda. `evitar`: fotos ya usadas en este post. Devuelve "stock:<archivo>" o null. */
async function buscarFoto(key: string, busqueda: string, semilla: number, evitar: Set<string>): Promise<string | null> {
  const res = await fetch(`https://api.pexels.com/v1/search?${new URLSearchParams({ query: busqueda, per_page: "15", orientation: "portrait" })}`, { headers: { Authorization: key }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) return null;
  const fotos = ((await res.json()) as { photos?: Foto[] }).photos ?? [];
  for (let k = 0; k < fotos.length; k++) {
    const f = fotos[(semilla + k) % fotos.length];
    const archivo = `pexels-${f.id}.jpg`;
    if (evitar.has(`stock:${archivo}`)) continue;
    const destino = path.join(carpetaStock(), archivo);
    if (!fs.existsSync(destino)) {
      const src = f.src.large2x ?? f.src.large ?? f.src.portrait;
      if (!src || !/^https:\/\/images\.pexels\.com\//.test(src)) continue;
      const img = await fetch(src, { signal: AbortSignal.timeout(30_000) });
      if (!img.ok) continue;
      await sharp(Buffer.from(await img.arrayBuffer())).resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 84 }).toFile(destino);
      fs.writeFileSync(creditosPath(), JSON.stringify({ ...creditos(), [archivo]: { autor: f.photographer, url: f.url, busqueda } }, null, 2));
    }
    return `stock:${archivo}`;
  }
  return null;
}

/**
 * Resuelve las láminas marcadas con foto "buscar": les pone una foto del banco según su búsqueda.
 * Si no hay llave o no hay resultados, la lámina queda sin foto. Devuelve el diseño listo para generar.
 */
export async function ponerFotos(d: Diseno, semilla: number): Promise<{ diseno: Diseno; sinFoto: number }> {
  const key = await getSecret("pexels_key");
  const usadas = new Set(d.laminas.map((l) => l.foto).filter((f) => f.startsWith("stock:")));
  let sinFoto = 0;
  const laminas = [];
  for (const [i, l] of d.laminas.entries()) {
    if (l.foto !== "buscar") {
      laminas.push(l);
      continue;
    }
    let foto = "";
    if (key && l.busqueda && CON_FOTO.includes(l.tipo)) {
      // La semilla cambia con el post y la lámina para no repetir siempre la primera foto de una búsqueda.
      const n = crypto.createHash("sha1").update(`${semilla}:${i}:${l.busqueda}`).digest().readUInt16BE(0);
      foto = (await buscarFoto(key, l.busqueda, n, usadas).catch(() => null)) ?? "";
    }
    if (foto) usadas.add(foto);
    else sinFoto++;
    laminas.push({ ...l, foto });
  }
  return { diseno: { ...d, laminas }, sinFoto };
}
