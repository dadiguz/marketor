import os from "node:os";
import path from "node:path";
import fs from "node:fs";

/**
 * Carpeta de datos del usuario, fuera del repositorio.
 * Mac/Linux: ~/.marketor · Windows: %APPDATA%\Marketor
 * Se puede cambiar con MARKETOR_HOME (útil para pruebas).
 */
export function dataDir(): string {
  const override = process.env.MARKETOR_HOME;
  const dir = override
    ? override
    : process.platform === "win32"
      ? path.join(process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming"), "Marketor")
      : path.join(os.homedir(), ".marketor");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

export const dbPath = () => path.join(dataDir(), "marketor.db");
export const settingsPath = () => path.join(dataDir(), "ajustes.json");

/** Archivos de una marca: logos, fotos, fuentes tipográficas y referencias. */
export function carpetaMarca(slug: string, sub?: "logos" | "fotos" | "fuentes" | "referencias"): string {
  const dir = path.join(dataDir(), "marcas", slug, sub ?? "");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
/** Imágenes generadas de un post. */
export const carpetaPost = (id: number) => path.join(dataDir(), "posts", String(id));

/** Resuelve una ruta relativa dentro de la carpeta de datos; null si intenta salirse. */
export function dentroDeDatos(rel: string): string | null {
  const base = path.resolve(dataDir());
  const abs = path.resolve(base, rel);
  return abs.startsWith(base + path.sep) ? abs : null;
}
