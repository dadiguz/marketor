import { createHash, randomBytes } from "node:crypto";
import { all, get, insert, json, run } from "./db";
import { DOMINIO } from "@/auth.config";

/**
 * Llaves de API para agentes (`mkt_…`). Cada agente es un usuario de tipo "bot" con correo
 * <nombre>@agentes.<dominio>: no puede entrar con Google. De la llave solo se guarda el sha256;
 * la llave completa se muestra una sola vez al crearla.
 */
export const PERMISOS = ["leer", "escribir", "publicar"] as const;
export type Permiso = (typeof PERMISOS)[number];

export const hashLlave = (llave: string) => createHash("sha256").update(llave).digest("hex");
const PATRON = /^mkt_[A-Za-z0-9_-]{43}$/;

/** Usuario agente con ese nombre. Lo crea si no existe. */
export async function agentePorNombre(nombre: string): Promise<number> {
  const slug =
    nombre
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "agente";
  const correo = `${slug}@agentes.${DOMINIO || "local"}`;
  const fila = await get<{ id: number; tipo: string }>(
    `INSERT INTO usuarios (email, nombre, tipo) VALUES (?, ?, 'bot')
     ON CONFLICT (email) DO UPDATE SET nombre = excluded.nombre RETURNING id, tipo`,
    correo,
    nombre.trim(),
  );
  if (!fila || fila.tipo !== "bot") throw new Error("Ese nombre ya es de una persona.");
  return fila.id;
}

/** Crea una llave para el agente. Devuelve la llave completa: solo se muestra esta vez. */
export async function crearLlave(agenteId: number, nombre: string, permisos: Permiso[], creadoPor: number | null): Promise<{ id: number; llave: string }> {
  const llave = `mkt_${randomBytes(32).toString("base64url")}`;
  const unicos = PERMISOS.filter((p) => p === "leer" || permisos.includes(p));
  const id = await insert(
    "INSERT INTO api_keys (usuario_id, nombre, prefijo, hash, permisos, creado_por_id) VALUES (?, ?, ?, ?, ?, ?)",
    agenteId,
    nombre,
    llave.slice(0, 8),
    hashLlave(llave),
    JSON.stringify(unicos),
    creadoPor,
  );
  return { id, llave };
}

export async function revocarLlave(id: number): Promise<boolean> {
  return (await run("UPDATE api_keys SET revocada_en = datetime('now') WHERE id = ? AND revocada_en IS NULL", id)).changes > 0;
}

export type LlaveFila = {
  id: number;
  nombre: string;
  prefijo: string;
  permisos: Permiso[];
  creado_en: string;
  ultimo_uso: string | null;
  revocada_en: string | null;
  agente: { id: number; nombre: string; email: string };
  creado_por: { id: number; nombre: string; foto: string; tipo: string } | null;
};

/** Para Ajustes: fechas en hora local. */
export async function listarLlaves(): Promise<LlaveFila[]> {
  const filas = await all<{
    id: number; nombre: string; prefijo: string; permisos: string; creado_en: string; ultimo_uso: string | null; revocada_en: string | null;
    agente_id: number; agente: string; agente_email: string; creador_id: number | null; creador: string | null; creador_foto: string | null; creador_tipo: string | null;
  }>(
    `SELECT k.id, k.nombre, k.prefijo, k.permisos, datetime(k.creado_en, 'localtime') AS creado_en, datetime(k.ultimo_uso, 'localtime') AS ultimo_uso, k.revocada_en,
            a.id AS agente_id, a.nombre AS agente, a.email AS agente_email,
            c.id AS creador_id, c.nombre AS creador, c.foto AS creador_foto, c.tipo AS creador_tipo
     FROM api_keys k JOIN usuarios a ON a.id = k.usuario_id LEFT JOIN usuarios c ON c.id = k.creado_por_id
     ORDER BY (k.revocada_en IS NOT NULL), k.id DESC`,
  );
  return filas.map((f) => ({
    id: f.id, nombre: f.nombre, prefijo: f.prefijo, permisos: json<Permiso[]>(f.permisos, ["leer"]), creado_en: f.creado_en, ultimo_uso: f.ultimo_uso, revocada_en: f.revocada_en,
    agente: { id: f.agente_id, nombre: f.agente, email: f.agente_email },
    creado_por: f.creador_id ? { id: f.creador_id, nombre: f.creador ?? "", foto: f.creador_foto ?? "", tipo: f.creador_tipo ?? "persona" } : null,
  }));
}

/** Valida la llave del header Authorization. Anota el último uso (a lo más una vez por minuto). */
export async function usuarioDeLlave(llave: string) {
  if (!PATRON.test(llave)) return null;
  const r = await get<{ key_id: number; permisos: string; id: number; email: string; nombre: string; foto: string }>(
    `SELECT k.id AS key_id, k.permisos, u.id, u.email, u.nombre, u.foto FROM api_keys k JOIN usuarios u ON u.id = k.usuario_id
     WHERE k.hash = ? AND k.revocada_en IS NULL AND u.tipo = 'bot'`,
    hashLlave(llave),
  );
  if (!r) return null;
  await run("UPDATE api_keys SET ultimo_uso = datetime('now') WHERE id = ? AND (ultimo_uso IS NULL OR ultimo_uso < datetime('now', '-1 minute'))", r.key_id);
  return { ...r, permisos: json<Permiso[]>(r.permisos, ["leer"]).filter((p): p is Permiso => (PERMISOS as readonly string[]).includes(p)) };
}
