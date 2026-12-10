/**
 * Archivos de la carpeta de datos (imágenes de posts y anuncios, archivos de marca, fotos de banco), con
 * miniaturas opcionales (?w=160|240|480|720). Lo usan /api/archivo (pantalla) y /api/v1/archivo (API).
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { dataDir, dentroDeDatos } from "./paths";

const TIPOS: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", pdf: "application/pdf",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf",
};
/** Solo archivos de marca, de posts y fotos de banco; nunca la base, los ajustes ni los secretos. */
const PERMITIDO = /^(marcas\/[a-z0-9-]+\/(logos|fotos|fuentes|referencias)\/[^/]+|posts\/\d+\/(\d+\.jpg|carrusel\.pdf)|stock\/[a-z0-9-]+\.jpg|ads\/\d+\/(base\/\d+\.jpg|v\d+\/[a-z]+\.jpg))$/;

const ANCHOS = new Set([160, 240, 480, 720]);

/** Miniatura guardada en <datos>/cache: la primera vez se genera, después se sirve tal cual. */
async function miniatura(abs: string, rel: string, w: number): Promise<Buffer> {
  const destino = path.join(dataDir(), "cache", `${w}`, rel.replace(/\.[a-z0-9]+$/i, ".webp"));
  const fuente = fs.statSync(abs).mtimeMs;
  if (fs.existsSync(destino) && fs.statSync(destino).mtimeMs >= fuente) return fs.readFileSync(destino);
  const out = await sharp(abs, { failOn: "none" }).resize({ width: w, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, out);
  return out;
}

export async function servirArchivo(req: Request, ruta: string[]): Promise<Response> {
  const rel = ruta.map(decodeURIComponent).join("/");
  const abs = PERMITIDO.test(rel) ? dentroDeDatos(rel) : null;
  const tipo = TIPOS[rel.split(".").pop()?.toLowerCase() ?? ""];
  if (!abs || !tipo || !fs.existsSync(abs)) return Response.json({ error: "No encontrado." }, { status: 404 });
  const url = new URL(req.url);
  const w = Number(url.searchParams.get("w"));
  const reducible = ANCHOS.has(w) && /^image\/(jpeg|png|webp)$/.test(tipo);
  const datos = reducible ? await miniatura(abs, rel, w) : fs.readFileSync(abs);
  // Con ?v= (la fecha del cambio) la URL cambia cuando cambia el archivo: se puede guardar sin preguntar.
  const versionada = url.searchParams.has("v");
  return new Response(new Uint8Array(datos), {
    headers: {
      "Content-Type": reducible ? "image/webp" : tipo,
      "Cache-Control": versionada ? "private, max-age=31536000, immutable" : "private, no-cache",
      // Un SVG subido no debe poder ejecutar scripts si se abre directo.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
