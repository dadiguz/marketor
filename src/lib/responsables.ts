import { all, get } from "./db";
import { ErrorServicio } from "./servicios/comun";

/**
 * Quién tiene lo que se crea. Lo que pide una persona queda asignado a ella; lo que hace un agente
 * (usuario "bot") queda asignado al responsable de la marca, o sin asignar si la marca no tiene. Solo se
 * asigna a personas. Es una asignación real: se puede cambiar o quitar después.
 */
export async function asignadoPara(quienId: number | null, brandId: number): Promise<number | null> {
  const r = await get<{ tipo: string | null; responsable: number | null }>(
    `SELECT (SELECT tipo FROM usuarios WHERE id = ?) AS tipo,
       (SELECT u.id FROM brands b JOIN usuarios u ON u.id = b.responsable_id AND u.tipo = 'persona' WHERE b.id = ?) AS responsable`,
    quienId,
    brandId,
  );
  if (quienId && r?.tipo === "persona") return quienId;
  return r?.responsable ?? null;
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

/* ---------- Quién lo tiene ---------- */

/**
 * Quién tiene un post, anuncio o semana: solo su asignado (sin asignar = nadie lo lleva). La marca: solo su
 * responsable. Las lecturas unen `usuarios ur ON ur.id = <alias>.asignado_id` y traen estas columnas.
 */
export const COLUMNAS_RESPONSABLE = "ur.id AS responsable_id, ur.nombre AS responsable_nombre, ur.foto AS responsable_foto";

/** Lo que traen las filas leídas con COLUMNAS_RESPONSABLE. */
export type ConResponsable = { responsable_id?: number | null; responsable_nombre?: string | null; responsable_foto?: string | null };

/** Filtro por persona: su id, "nadie" (sin responsable) o null (todos). */
export type De = number | "nadie" | null;

/** Condición SQL (con " AND ") y sus parámetros para filtrar por quién lo tiene (`expr`: la columna asignado_id). */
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

/** Quién tiene esto, para la API: la persona asignada o null (sin asignar = nadie). */
export function responsableApi(r: ConResponsable) {
  return r.responsable_id ? { id: r.responsable_id, nombre: r.responsable_nombre ?? "" } : null;
}
