import { get } from "./db";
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
