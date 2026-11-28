import { all, get, run } from "./db";
import { errorLegible } from "./llm";

/**
 * Trabajos largos en segundo plano. La acción que los pide responde de inmediato y el trabajo sigue
 * aunque la persona cambie de pantalla; un aviso flotante lo muestra hasta que termina y se cierra.
 */
export type Tarea = { id: number; titulo: string; estado: "corriendo" | "lista" | "fallida"; mensaje: string; enlace: string; creado_en: string };

export class Ocupado extends Error {}

/**
 * Empieza un trabajo. `clave` impide dos trabajos sobre lo mismo a la vez (por ejemplo, el mismo post).
 * La función devuelve el mensaje final y, si quiere, a dónde ir a ver el resultado.
 */
export function lanzar(o: { brandId: number; titulo: string; clave?: string }, fn: () => Promise<{ mensaje: string; enlace?: string }>): number {
  if (o.clave && get("SELECT 1 FROM tareas WHERE clave = ? AND estado = 'corriendo'", o.clave)) throw new Ocupado("Ya hay un trabajo en curso sobre esto. Espera a que termine.");
  const id = Number(run("INSERT INTO tareas (brand_id, clave, titulo) VALUES (?, ?, ?)", o.brandId, o.clave ?? "", o.titulo).lastInsertRowid);
  void (async () => {
    try {
      const r = await fn();
      run("UPDATE tareas SET estado = 'lista', mensaje = ?, enlace = ?, terminado_en = datetime('now') WHERE id = ?", r.mensaje, r.enlace ?? "", id);
    } catch (e) {
      run("UPDATE tareas SET estado = 'fallida', mensaje = ?, terminado_en = datetime('now') WHERE id = ?", errorLegible(e), id);
    }
  })();
  return id;
}

/** Lo que debe verse en el aviso flotante: lo que corre y lo terminado que nadie ha cerrado. */
export const tareasVisibles = () =>
  all<Tarea>("SELECT id, titulo, estado, mensaje, enlace, creado_en FROM tareas WHERE visto = 0 AND (estado = 'corriendo' OR terminado_en >= datetime('now', '-1 day')) ORDER BY id");

export const cerrarTarea = (id: number) => run("UPDATE tareas SET visto = 1 WHERE id = ? AND estado <> 'corriendo'", id);

/** Al arrancar: lo que quedó corriendo de una sesión anterior ya no va a terminar. */
export function cerrarTareasHuerfanas() {
  run("UPDATE tareas SET estado = 'fallida', mensaje = 'La app se reinició antes de terminar. Vuelve a pedirlo.', terminado_en = datetime('now') WHERE estado = 'corriendo'");
}
