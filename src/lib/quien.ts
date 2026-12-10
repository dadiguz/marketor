import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Quién pidió el trabajo que corre ahora, para que el consumo de Claude y lo que se crea queden a su nombre
 * aunque el trabajo siga en segundo plano después de responder. Lo fijan `lanzar`, la API (/api/v1) y las
 * generaciones de posts con `comoUsuario`; todo lo que se encadena dentro (promesas, timers) lo hereda.
 */
const enCurso = new AsyncLocalStorage<{ uid: number | null }>();

export function comoUsuario<T>(uid: number | null | undefined, fn: () => T): T {
  // Siempre se fija (aunque sea null) para no heredar al usuario de otro trabajo que lo arrancó.
  return enCurso.run({ uid: uid ?? null }, fn);
}

/** Usuario fijado con `comoUsuario`, o null (agendador, arranque, scripts). */
export const usuarioEnCurso = (): number | null => enCurso.getStore()?.uid ?? null;
