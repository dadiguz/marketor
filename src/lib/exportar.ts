import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { all, db } from "./db";
import { dataDir } from "./paths";
import { zip, type Entrada } from "./zip";

/**
 * "Exportar todo": un .zip con
 * - tablas/<tabla>.csv: cada tabla de la base, para abrir en Excel o Sheets;
 * - marketor.db: copia completa de la base, para restaurar en otra máquina;
 * - los archivos de la carpeta de datos (ajustes, marcas, imágenes de los posts).
 * Nunca incluye secretos (llavero, archivo cifrado, sal) ni los logs.
 */
export const NO_EXPORTAR = new Set(["secretos.enc.json", ".sal", "logs", "respaldos", "marketor.db", "marketor.db-wal", "marketor.db-shm", "marketor.db.importando"]);

function celda(v: unknown): string {
  if (v == null) return "";
  const s = v instanceof Uint8Array ? Buffer.from(v).toString("base64") : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function tablaCsv(tabla: string): Buffer {
  const cols = all<{ name: string }>(`SELECT name FROM pragma_table_info(?)`, tabla).map((c) => c.name);
  const filas = db().prepare(`SELECT * FROM "${tabla.replace(/"/g, '""')}"`).all() as Record<string, unknown>[];
  const lineas = [cols.map(celda).join(","), ...filas.map((f) => cols.map((c) => celda(f[c])).join(","))];
  // BOM para que Excel lea los acentos como UTF-8.
  return Buffer.from("﻿" + lineas.join("\r\n") + "\r\n", "utf8");
}

/** Copia consistente de la base aunque la app esté escribiendo (incluye lo que sigue en el WAL). */
function copiaBase(): Buffer {
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "marketor-export-")), "marketor.db");
  try {
    db().prepare("VACUUM INTO ?").run(tmp);
    return fs.readFileSync(tmp);
  } finally {
    fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
  }
}

function archivos(dir: string, base = ""): Entrada[] {
  const out: Entrada[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!base && NO_EXPORTAR.has(e.name)) continue;
    const rel = base ? `${base}/${e.name}` : e.name;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...archivos(abs, rel));
    else if (e.isFile()) out.push({ nombre: `archivos/${rel}`, datos: fs.readFileSync(abs) });
  }
  return out;
}

export function exportarTodo(): Buffer {
  const tablas = all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> '_migrations' ORDER BY name").map((t) => t.name);
  return zip([...tablas.map((t) => ({ nombre: `tablas/${t}.csv`, datos: tablaCsv(t) })), { nombre: "marketor.db", datos: copiaBase() }, ...archivos(dataDir())]);
}
