import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { del, put } from "@vercel/blob";
import { getSecret } from "./secrets";
import { dataDir } from "./paths";

/**
 * Almacenamiento público temporal. Instagram no recibe el archivo de la imagen: pide una dirección de
 * internet y la descarga desde ahí. Las imágenes se suben a Vercel Blob justo antes de publicar y se
 * borran al terminar. El almacén (store) debe ser de acceso público.
 */

/**
 * Dominio público propio: si la app vive en internet con https (AUTH_URL), las imágenes se sirven
 * desde /publico/<nombre al azar>.jpg mientras Instagram las descarga, y se borran al terminar.
 * Así no hace falta Vercel Blob en el servidor.
 */
export function dominioPublico(): string | null {
  const u = process.env.AUTH_URL ?? "";
  try {
    const url = new URL(u);
    return url.protocol === "https:" && !/^(localhost|127\.|10\.|192\.168\.)/.test(url.hostname) ? url.origin : null;
  } catch {
    return null;
  }
}
export const carpetaPublica = () => {
  const dir = path.join(dataDir(), "publico");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};

export const hayAlmacen = async () => Boolean(dominioPublico() || (await getSecret("vercel_blob")));

async function token(): Promise<string> {
  const t = await getSecret("vercel_blob");
  if (!t) throw new Error("Falta el token de Vercel Blob. Agrégalo en Ajustes para publicar en Instagram.");
  return t;
}

export async function subirTemporal(datos: Buffer, nombre: string): Promise<string> {
  const dominio = dominioPublico();
  if (dominio && !(await getSecret("vercel_blob"))) {
    const archivo = `${crypto.randomBytes(16).toString("hex")}.jpg`;
    fs.writeFileSync(path.join(carpetaPublica(), archivo), datos);
    void nombre;
    return `${dominio}/publico/${archivo}`;
  }
  const r = await put(`marketor/${crypto.randomBytes(8).toString("hex")}-${nombre}`, datos, { access: "public", token: await token(), contentType: "image/jpeg", addRandomSuffix: false });
  return r.url;
}

export async function borrarTemporales(urls: string[]) {
  if (!urls.length) return;
  const propias = urls.filter((u) => /\/publico\/[a-f0-9]{32}\.jpg$/.test(u));
  for (const u of propias) fs.rmSync(path.join(carpetaPublica(), u.split("/").pop()!), { force: true });
  urls = urls.filter((u) => !propias.includes(u));
  if (!urls.length) return;
  try {
    await del(urls, { token: await token() });
  } catch {
    /* si no se pudo borrar, quedan en el almacén; no afecta al post */
  }
}

/** Sube y borra un archivo mínimo para comprobar que el token sirve y que el almacén es público. */
export async function probarAlmacen(tok: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const r = await put(`marketor/prueba-${crypto.randomBytes(6).toString("hex")}.txt`, "ok", { access: "public", token: tok, contentType: "text/plain", addRandomSuffix: false });
    const visible = await fetch(r.url, { signal: AbortSignal.timeout(10_000) }).then((x) => x.ok).catch(() => false);
    await del(r.url, { token: tok }).catch(() => {});
    return visible ? { ok: true } : { ok: false, error: "El archivo se subió pero no se puede leer desde fuera. Revisa que el almacén sea de acceso público." };
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    return { ok: false, error: /access/i.test(m) && /private/i.test(m) ? "Ese almacén es privado. Crea uno de acceso público en Vercel." : `Vercel no aceptó el token: ${m.replace(/^Vercel Blob:\s*/i, "")}` };
  }
}
