import { AsyncLocalStorage } from "node:async_hooks";
import { run } from "./db";

/**
 * En qué va un trabajo de Claude, para la barra de la página del post. Quien arranca el trabajo fija a dónde va el
 * avance (`conAvance`: una tarea o un post que se genera) y cada paso por dentro lo cuenta con `avance(etapa, %)`.
 * `tramo` reparte la barra entre pasos: lo que pasa dentro de `tramo(40, 70, …)` y dice 50 % queda en 55 %.
 * Fuera de un trabajo (guardar a mano, scripts) `avance` no hace nada.
 */
type Destino = { tarea?: number; post?: number; desde: number; hasta: number };
const actual = new AsyncLocalStorage<Destino>();

export function conAvance<T>(d: { tarea?: number; post?: number }, fn: () => T): T {
  return actual.run({ ...d, desde: 0, hasta: 100 }, fn);
}

/** Corre `fn` con su avance dentro de [desde, hasta] del tramo actual. */
export function tramo<T>(desde: number, hasta: number, fn: () => T): T {
  const d = actual.getStore();
  if (!d) return fn();
  const ancho = d.hasta - d.desde;
  return actual.run({ ...d, desde: d.desde + (ancho * desde) / 100, hasta: d.desde + (ancho * hasta) / 100 }, fn);
}

/** Cuenta en qué va el trabajo. `progreso` de 0 a 100 dentro del tramo; null si esta etapa no tiene medida. */
export async function avance(etapa: string, progreso: number | null = null): Promise<void> {
  const d = actual.getStore();
  if (!d) return;
  const p = progreso === null ? null : Math.round(d.desde + ((d.hasta - d.desde) * Math.max(0, Math.min(100, progreso))) / 100);
  try {
    if (d.tarea) await run("UPDATE tareas SET etapa = ?, progreso = ? WHERE id = ? AND estado = 'corriendo'", etapa.slice(0, 120), p, d.tarea);
    if (d.post) await run("UPDATE posts SET etapa = ?, progreso = ? WHERE id = ? AND estado = 'generando'", etapa.slice(0, 120), p, d.post);
  } catch {
    /* el avance es un extra: si no se guarda, el trabajo sigue */
  }
}
