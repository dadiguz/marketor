import fs from "node:fs";
import path from "node:path";
import { all } from "./db";
import { dataDir } from "./paths";
import { zip, type Entrada } from "./zip";

/**
 * "Exportar todo": un .zip con
 * - tablas/<tabla>.csv: cada tabla de la base, para abrir en Excel o Sheets;
 * - datos.json: las mismas tablas, para restaurar con "Importar todo";
 * - archivos/: la carpeta de datos (marcas, imágenes de los posts, fotos de banco).
 * Nunca incluye secretos ni ajustes (tabla kv).
 */
export const NO_EXPORTAR = new Set(["cache", "respaldos", "logs", "publico"]);
// Las llaves de agentes (api_keys) nunca salen ni se borran al importar.
const TABLAS_FUERA = new Set(["_migrations", "kv", "tareas", "api_keys"]);

function celda(v: unknown): string {
  if (v == null) return "";
  const s = v instanceof Uint8Array ? Buffer.from(v).toString("base64") : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function tablasDeLaApp(): Promise<string[]> {
  const t = await all<{ table_name: string }>("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name");
  return t.map((x) => x.table_name).filter((x) => !TABLAS_FUERA.has(x));
}

export async function columnas(tabla: string): Promise<string[]> {
  return (await all<{ column_name: string }>("SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ? ORDER BY ordinal_position", tabla)).map((c) => c.column_name);
}

const filasDe = (tabla: string) => all<Record<string, unknown>>(`SELECT * FROM "${tabla.replace(/"/g, '""')}" ORDER BY 1`);

function csv(cols: string[], filas: Record<string, unknown>[]): Buffer {
  const lineas = [cols.map(celda).join(","), ...filas.map((f) => cols.map((c) => celda(f[c])).join(","))];
  // BOM para que Excel lea los acentos como UTF-8.
  return Buffer.from("﻿" + lineas.join("\r\n") + "\r\n", "utf8");
}

function archivos(dir: string, base = ""): Entrada[] {
  if (!fs.existsSync(dir)) return [];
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

export async function exportarTodo(): Promise<Buffer> {
  const entradas: Entrada[] = [];
  const datos: Record<string, Record<string, unknown>[]> = {};
  for (const t of await tablasDeLaApp()) {
    const filas = await filasDe(t);
    datos[t] = filas;
    entradas.push({ nombre: `tablas/${t}.csv`, datos: csv(await columnas(t), filas) });
  }
  entradas.push({ nombre: "datos.json", datos: Buffer.from(JSON.stringify({ formato: 2, tablas: datos }), "utf8") });
  return zip([...entradas, ...archivos(dataDir())]);
}
