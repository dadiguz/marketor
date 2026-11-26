import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { closeDb, get } from "./db";
import { dataDir, dbPath } from "./paths";
import { exportarTodo, NO_EXPORTAR } from "./exportar";
import { leerZip } from "./zip";

/**
 * Importa un .zip hecho con "Exportar todo": reemplaza la base y los archivos de la carpeta de datos.
 * Antes guarda lo actual en <datos>/respaldos/. No toca secretos (la llave de Claude).
 */
function validarBase(archivo: string) {
  let d: DatabaseSync | null = null;
  try {
    d = new DatabaseSync(archivo, { readOnly: true });
    const ok = d.prepare("PRAGMA integrity_check").get() as { integrity_check: string };
    const t = d.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'brands'").get();
    if (ok.integrity_check !== "ok" || !t) throw new Error();
  } catch {
    throw new Error("El archivo no es un respaldo de Marketor.");
  } finally {
    d?.close();
  }
}

export function importarTodo(zip: Buffer): { marcas: number; posts: number; respaldo: string } {
  const entradas = leerZip(zip);
  const base = entradas.get("marketor.db");
  if (!base || base.subarray(0, 16).toString("latin1") !== "SQLite format 3\0") {
    throw new Error("El archivo no es un respaldo de Marketor. Si es el paquete de una marca, impórtalo desde Inicio.");
  }
  const dir = path.resolve(dataDir());
  const nueva = path.join(dir, "marketor.db.importando");
  fs.writeFileSync(nueva, base, { mode: 0o600 });
  try {
    validarBase(nueva);
  } catch (e) {
    fs.rmSync(nueva, { force: true });
    throw e;
  }

  // Archivos: rutas dentro de la carpeta de datos, nunca secretos ni logs.
  const archivos: [string, Buffer][] = [];
  for (const [nombre, datos] of entradas) {
    if (!nombre.startsWith("archivos/")) continue;
    const rel = nombre.slice("archivos/".length);
    const destino = path.resolve(dir, rel);
    if (!rel || !destino.startsWith(dir + path.sep) || NO_EXPORTAR.has(rel.split("/")[0])) continue;
    archivos.push([destino, datos]);
  }

  // Copia de lo actual antes de reemplazar.
  const respaldos = path.join(dir, "respaldos");
  fs.mkdirSync(respaldos, { recursive: true });
  const respaldo = path.join(respaldos, `antes-de-importar-${new Date().toISOString().replace(/[:.]/g, "-")}.zip`);
  fs.writeFileSync(respaldo, exportarTodo(), { mode: 0o600 });

  // Cambio de base: síncrono, sin otra petición en medio.
  closeDb();
  for (const f of [dbPath(), `${dbPath()}-wal`, `${dbPath()}-shm`]) fs.rmSync(f, { force: true });
  fs.renameSync(nueva, dbPath());

  // Las carpetas que trae el respaldo (marcas, posts) se reemplazan enteras.
  const carpetas = new Set(archivos.map(([d]) => path.relative(dir, d).split(path.sep)).filter((p) => p.length > 1).map((p) => p[0]));
  for (const c of carpetas) fs.rmSync(path.join(dir, c), { recursive: true, force: true });
  for (const [destino, datos] of archivos) {
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, datos);
  }

  return {
    marcas: get<{ c: number }>("SELECT COUNT(*) c FROM brands")?.c ?? 0,
    posts: get<{ c: number }>("SELECT COUNT(*) c FROM posts")?.c ?? 0,
    respaldo,
  };
}
