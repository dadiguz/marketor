import { all, get } from "./db";
import { ErrorServicio } from "./servicios/comun";

/**
 * Quién tiene lo que se crea. Lo que pide una persona queda asignado a ella; lo que hace un agente
 * (usuario "bot") cae en el responsable de la marca, o si no hay, en quien creó la marca. Solo se
 * asigna a personas.
 */
export async function asignadoPara(quienId: number | null, brandId: number): Promise<number | null> {
  const r = await get<{ tipo: string | null; responsable: number | null; creador: number | null }>(
    `SELECT (SELECT tipo FROM usuarios WHERE id = ?) AS tipo,
       (SELECT u.id FROM brands b JOIN usuarios u ON u.id = b.responsable_id AND u.tipo = 'persona' WHERE b.id = ?) AS responsable,
       (SELECT u.id FROM brands b JOIN usuarios u ON u.id = b.creado_por_id AND u.tipo = 'persona' WHERE b.id = ?) AS creador`,
    quienId,
    brandId,
    brandId,
  );
  if (quienId && r?.tipo === "persona") return quienId;
  return r?.responsable ?? r?.creador ?? null;
}

/** Id de una persona (para asignar). Null si no existe o no es persona. */
export const esPersona = async (id: number) => !!(await get("SELECT 1 FROM usuarios WHERE id = ? AND tipo = 'persona'", id));

/**
 * Quién tiene lo que se crea, con lo que pidió quien lo crea: `asignarA` (una persona) manda; si no viene,
 * la regla de siempre (persona = suya; agente = responsable de la marca).
 */
export async function asignadoAl(quienId: number | null, brandId: number, asignarA?: number | null): Promise<number | null> {
  if (asignarA === undefined || asignarA === null) return asignadoPara(quienId, brandId);
  if (!(await esPersona(asignarA))) throw new ErrorServicio("Solo se asigna a personas.");
  return asignarA;
}

/* ---------- Quién lo tiene (herencia) ---------- */

/** Id de `col` solo si es una persona (los agentes no tienen nada a su cargo). */
const siPersona = (col: string) => `(SELECT u.id FROM usuarios u WHERE u.id = ${col} AND u.tipo = 'persona')`;

/** Quién lleva una marca: su responsable; si no hay, quien la creó (si es persona). SQL sobre el alias de brands. */
export const RESPONSABLE_MARCA = (b = "b") => `COALESCE(${b}.responsable_id, ${siPersona(`${b}.creado_por_id`)})`;

/**
 * Quién tiene un post, anuncio o semana (alias de posts, ads o propuestas): su asignado; si no, el responsable
 * de la marca; si no, quien creó la marca; si no, quien lo pidió. Solo personas.
 */
export const RESPONSABLE = (t: string) =>
  `COALESCE(${t}.asignado_id, (SELECT ${RESPONSABLE_MARCA("rb")} FROM brands rb WHERE rb.id = ${t}.brand_id), ${siPersona(`${t}.creado_por_id`)})`;

/** Columnas con el responsable heredado y su foto, para unir a `usuarios ur ON ur.id = RESPONSABLE(t)`. */
export const COLUMNAS_RESPONSABLE = "ur.id AS responsable_id, ur.nombre AS responsable_nombre, ur.foto AS responsable_foto";

/** Lo que traen las filas leídas con COLUMNAS_RESPONSABLE. */
export type ConResponsable = { responsable_id?: number | null; responsable_nombre?: string | null; responsable_foto?: string | null };

/** Filtro por persona: su id, "nadie" (sin responsable) o null (todos). */
export type De = number | "nadie" | null;

/** Condición SQL (con " AND ") y sus parámetros para filtrar por el responsable heredado. */
export function filtroDe(expr: string, de: De): { sql: string; params: number[] } {
  if (de === null) return { sql: "", params: [] };
  if (de === "nadie") return { sql: ` AND ${expr} IS NULL`, params: [] };
  return { sql: ` AND ${expr} = ?`, params: [de] };
}

/** Una persona del equipo, para avatares, selectores y filtros. */
export type Miembro = { id: number; nombre: string; foto: string };

/** Las personas del equipo (los agentes no tienen cosas a su cargo), en orden de alta. */
export const equipo = () => all<Miembro>("SELECT id, COALESCE(NULLIF(nombre, ''), split_part(email, '@', 1)) AS nombre, foto FROM usuarios WHERE tipo = 'persona' ORDER BY id");

/** ?de= de la URL: un id del equipo, "nadie", o null (sin filtro; también si el id no es del equipo). */
export function deParam(raw: string | string[] | undefined, miembros: Miembro[]): De {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (v === "nadie") return "nadie";
  if (v && /^\d{1,9}$/.test(v) && miembros.some((m) => m.id === Number(v))) return Number(v);
  return null;
}

/** Quién tiene esto ahora, para la API: la persona (heredada si no tiene asignado) o null. */
export function responsableApi(r: ConResponsable & { asignado_id?: number | null }) {
  return r.responsable_id ? { id: r.responsable_id, nombre: r.responsable_nombre ?? "", heredado: r.responsable_id !== r.asignado_id } : null;
}
