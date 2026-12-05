import { all, get, run, insert } from "./db";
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
export async function lanzar(o: { brandId: number; titulo: string; clave?: string; usuarioId?: number | null }, fn: () => Promise<{ mensaje: string; enlace?: string }>): Promise<number> {
  if (o.clave && await get("SELECT 1 FROM tareas WHERE clave = ? AND estado = 'corriendo'", o.clave)) throw new Ocupado("Ya hay un trabajo en curso sobre esto. Espera a que termine.");
  let id: number;
  try {
    id = await insert("INSERT INTO tareas (brand_id, clave, titulo, usuario_id) VALUES (?, ?, ?, ?)", o.brandId, o.clave ?? "", o.titulo, o.usuarioId ?? null);
  } catch (e) {
    // Dos clics a la vez: el índice único de la base detiene el segundo.
    if ((e as { code?: string }).code === "23505") throw new Ocupado("Ya hay un trabajo en curso sobre esto. Espera a que termine.");
    throw e;
  }
  void (async () => {
    try {
      const r = await fn();
      await run("UPDATE tareas SET estado = 'lista', mensaje = ?, enlace = ?, terminado_en = datetime('now') WHERE id = ?", r.mensaje, r.enlace ?? "", id);
    } catch (e) {
      await run("UPDATE tareas SET estado = 'fallida', mensaje = ?, terminado_en = datetime('now') WHERE id = ?", errorLegible(e), id);
    }
  })();
  return id;
}

/** Lo que debe verse en el aviso flotante: lo que corre y lo terminado que nadie ha cerrado. */
export const tareasVisibles = async () =>
  await all<Tarea>("SELECT id, titulo, estado, mensaje, enlace, creado_en FROM tareas WHERE visto = 0 AND (estado = 'corriendo' OR terminado_en >= datetime('now', '-1 day')) ORDER BY id");

export const cerrarTarea = async (id: number) => await run("UPDATE tareas SET visto = 1 WHERE id = ? AND estado <> 'corriendo'", id);

/** Al arrancar: lo que quedó corriendo de una sesión anterior ya no va a terminar. */
export async function cerrarTareasHuerfanas() {
  await run("UPDATE tareas SET estado = 'fallida', mensaje = 'La app se reinició antes de terminar. Vuelve a pedirlo.', terminado_en = datetime('now') WHERE estado = 'corriendo'");
}
