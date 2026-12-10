import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { all, get, run, tx, type SqlParam } from "./db";
import { dataDir } from "./paths";
import { columnas, exportarTodo, NO_EXPORTAR, tablasDeLaApp } from "./exportar";
import { leerZip } from "./zip";

/**
 * Importa un .zip hecho con "Exportar todo": reemplaza los datos de la base y los archivos.
 * Acepta el formato nuevo (datos.json) y el de la versión de escritorio (marketor.db, SQLite):
 * así se pasa lo que había en la Mac al servidor. Antes guarda lo actual en <datos>/respaldos/.
 * No toca secretos ni ajustes (tabla kv), las cuentas de usuario ni las llaves de agentes (api_keys).
 */
// Orden de inserción: primero lo que otras tablas referencian.
const ORDEN = ["usuarios", "brands", "brand_facts", "pillars", "networks", "sources", "topics", "refs", "cuentas", "brand_cuentas", "connections", "propuestas", "posts", "ads", "ad_variantes", "usage_log", "audit_log"];
const NO_REEMPLAZAR = new Set(["usuarios"]);

type Tablas = Record<string, Record<string, unknown>[]>;

async function deSqlite(base: Buffer): Promise<Tablas> {
  const { DatabaseSync } = await import("node:sqlite");
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "marketor-import-")), "base.db");
  fs.writeFileSync(tmp, base);
  const d = new DatabaseSync(tmp, { readOnly: true });
  try {
    const nombres = (d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map((t) => t.name);
    if (!nombres.includes("brands")) throw new Error("El archivo no es un respaldo de Marketor.");
    const out: Tablas = {};
    for (const n of nombres) out[n] = (d.prepare(`SELECT * FROM "${n.replace(/"/g, '""')}"`).all() as Record<string, unknown>[]).map((r) => ({ ...r }));
    return out;
  } finally {
    d.close();
    fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
  }
}

const q = (s: string) => `"${s.replace(/"/g, '""')}"`;

async function cargarTablas(tablas: Tablas) {
  const destino = new Set(await tablasDeLaApp());
  const lista = [...ORDEN.filter((t) => destino.has(t) && tablas[t]), ...Object.keys(tablas).filter((t) => destino.has(t) && !ORDEN.includes(t))];
  await tx(async () => {
    const vaciar = [...destino].filter((t) => !NO_REEMPLAZAR.has(t));
    if (vaciar.length) await run(`TRUNCATE ${vaciar.map(q).join(", ")} RESTART IDENTITY CASCADE`);
    for (const t of lista) {
      const cols = new Set(await columnas(t));
      for (const fila of tablas[t]) {
        const ks = Object.keys(fila).filter((k) => cols.has(k));
        if (!ks.length) continue;
        const vals = ks.map((k) => (fila[k] === undefined ? null : (fila[k] as SqlParam)));
        await run(`INSERT INTO ${q(t)} (${ks.map(q).join(", ")}) VALUES (${ks.map(() => "?").join(", ")}) ON CONFLICT DO NOTHING`, ...vals);
      }
      if (cols.has("id")) await all(`SELECT setval(pg_get_serial_sequence('${t.replace(/'/g, "''")}', 'id'), COALESCE(MAX(id), 1), MAX(id) IS NOT NULL) FROM ${q(t)}`);
    }
  });
}

export async function importarTodo(archivo: Buffer): Promise<{ marcas: number; posts: number; respaldo: string }> {
  const entradas = leerZip(archivo);
  const json = entradas.get("datos.json");
  const sqlite = entradas.get("marketor.db");
  let tablas: Tablas;
  if (json) {
    try {
      tablas = (JSON.parse(json.toString("utf8")) as { tablas: Tablas }).tablas;
    } catch {
      throw new Error("El respaldo está dañado (datos.json ilegible).");
    }
  } else if (sqlite && sqlite.subarray(0, 16).toString("latin1") === "SQLite format 3\0") {
    tablas = await deSqlite(sqlite);
  } else {
    throw new Error("El archivo no es un respaldo de Marketor. Si es el paquete de una marca, impórtalo desde Inicio.");
  }
  if (!tablas?.brands) throw new Error("El archivo no es un respaldo de Marketor.");

  const dir = path.resolve(dataDir());
  const archivos: [string, Buffer][] = [];
  for (const [nombre, datos] of entradas) {
    if (!nombre.startsWith("archivos/")) continue;
    const rel = nombre.slice("archivos/".length);
    const destino = path.resolve(dir, rel);
    // Solo carpetas de la app: nada de la base vieja, ajustes ni secretos de la versión de escritorio.
    if (!rel || !destino.startsWith(dir + path.sep) || NO_EXPORTAR.has(rel.split("/")[0]) || !/^(marcas|posts|stock|ads)\//.test(rel)) continue;
    archivos.push([destino, datos]);
  }

  const respaldos = path.join(dir, "respaldos");
  fs.mkdirSync(respaldos, { recursive: true });
  const respaldo = path.join(respaldos, `antes-de-importar-${new Date().toISOString().replace(/[:.]/g, "-")}.zip`);
  fs.writeFileSync(respaldo, await exportarTodo(), { mode: 0o600 });

  await cargarTablas(tablas);

  const carpetas = new Set(archivos.map(([d]) => path.relative(dir, d).split(path.sep)[0]));
  for (const c of carpetas) fs.rmSync(path.join(dir, c), { recursive: true, force: true });
  for (const [destino, datos] of archivos) {
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, datos);
  }

  return {
    marcas: (await get<{ c: number }>("SELECT COUNT(*) c FROM brands"))?.c ?? 0,
    posts: (await get<{ c: number }>("SELECT COUNT(*) c FROM posts"))?.c ?? 0,
    respaldo,
  };
}
