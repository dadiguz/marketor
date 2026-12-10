import { all, get, run, insert } from "./db";
import { errorLegible } from "./llm";

/**
 * Trabajos largos en segundo plano. La acción que los pide responde de inmediato y el trabajo sigue
 * aunque la persona cambie de pantalla; un aviso flotante lo muestra hasta que termina y se cierra.
 */
export type Tarea = { id: number; titulo: string; estado: "corriendo" | "lista" | "fallida"; mensaje: string; enlace: string; creado_en: string; terminado_en: string | null; segundos: number; persona: string | null; foto: string | null; tipo: string | null };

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

/** Trabajo que corre ahora sobre esto (clave "post:12", "ad:3"…), con quién lo pidió. Null si no hay. */
export async function ocupado(clave: string): Promise<{ id: number; titulo: string; persona: string | null } | null> {
  return (
    (await get<{ id: number; titulo: string; persona: string | null }>(
      "SELECT t.id, t.titulo, u.nombre AS persona FROM tareas t LEFT JOIN usuarios u ON u.id = t.usuario_id WHERE t.clave = ? AND t.estado = 'corriendo' ORDER BY t.id DESC LIMIT 1",
      clave,
    )) ?? null
  );
}

/** "Claude lo está trabajando (Revisar calidad…, lo pidió Ana). Espera a que termine." */
export const mensajeOcupado = (o: { titulo: string; persona: string | null }) =>
  `Claude lo está trabajando (${o.titulo}${o.persona ? `, lo pidió ${o.persona}` : ""}). Espera a que termine.`;

/** Lo que debe verse en el aviso flotante: lo que corre y lo terminado que nadie ha cerrado. */
export const tareasVisibles = async () =>
  await all<Tarea>(
    `SELECT t.id, t.titulo, t.estado, t.mensaje, t.enlace, t.creado_en, t.terminado_en,
       CAST(extract(epoch FROM (COALESCE(t.terminado_en, datetime('now'))::timestamp - t.creado_en::timestamp)) AS INTEGER) AS segundos,
       u.nombre AS persona, u.foto, u.tipo
     FROM tareas t LEFT JOIN usuarios u ON u.id = t.usuario_id
     WHERE t.visto = 0 AND (t.estado = 'corriendo' OR t.terminado_en >= datetime('now', '-1 day')) ORDER BY t.id`,
  );

export const cerrarTarea = async (id: number) => await run("UPDATE tareas SET visto = 1 WHERE id = ? AND estado <> 'corriendo'", id);

/** Al arrancar: lo que quedó corriendo de una sesión anterior ya no va a terminar. */
export async function cerrarTareasHuerfanas() {
  await run("UPDATE tareas SET estado = 'fallida', mensaje = 'La app se reinició antes de terminar. Vuelve a pedirlo.', terminado_en = datetime('now') WHERE estado = 'corriendo'");
}
