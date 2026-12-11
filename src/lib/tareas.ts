import { all, get, run, insert, json } from "./db";
import { comoUsuario } from "./quien";
import { errorLegible } from "./llm";
import { conAvance } from "./avance";

/**
 * Trabajos largos en segundo plano. La acción que los pide responde de inmediato y el trabajo sigue
 * aunque la persona cambie de pantalla; un aviso flotante lo muestra hasta que termina y se cierra.
 */
export type Tarea = { id: number; titulo: string; estado: "corriendo" | "lista" | "fallida"; mensaje: string; enlace: string; creado_en: string; terminado_en: string | null; segundos: number; persona: string | null; foto: string | null; tipo: string | null };

export class Ocupado extends Error {}

/** Qué se pidió sobre un post, para nombrar el trabajo en pantalla y reintentarlo igual si falla. */
export type AccionTarea =
  | { tipo: "revisar"; corregir: boolean }
  | { tipo: "segunda_revision" }
  | { tipo: "lamina"; n: number; comentario: string }
  | { tipo: "gol"; gol: boolean };

/**
 * Empieza un trabajo. `clave` impide dos trabajos sobre lo mismo a la vez (por ejemplo, el mismo post).
 * `recurso` dice qué toca ("post:12", "marca:3"…) para la API. La función devuelve el mensaje final, si quiere
 * a dónde ir a ver el resultado, y si quiere un `resultado` (por ejemplo, los ids de los posts creados).
 * Corre a nombre de quien lo pidió: el consumo de Claude y lo que se crea quedan suyos.
 */
export async function lanzar(
  o: { brandId: number; titulo: string; clave?: string; usuarioId?: number | null; recurso?: string; accion?: AccionTarea },
  fn: () => Promise<{ mensaje: string; enlace?: string; resultado?: unknown }>,
): Promise<number> {
  if (o.clave && await get("SELECT 1 FROM tareas WHERE clave = ? AND estado = 'corriendo'", o.clave)) throw new Ocupado("Ya hay un trabajo en curso sobre esto. Espera a que termine.");
  let id: number;
  try {
    id = await insert(
      "INSERT INTO tareas (brand_id, clave, titulo, usuario_id, recurso, accion) VALUES (?, ?, ?, ?, ?, ?)",
      o.brandId, o.clave ?? "", o.titulo, o.usuarioId ?? null, o.recurso ?? o.clave ?? "", o.accion ? JSON.stringify(o.accion) : null,
    );
  } catch (e) {
    // Dos clics a la vez: el índice único de la base detiene el segundo.
    if ((e as { code?: string }).code === "23505") throw new Ocupado("Ya hay un trabajo en curso sobre esto. Espera a que termine.");
    throw e;
  }
  void comoUsuario(o.usuarioId, () => conAvance({ tarea: id }, async () => {
    try {
      const r = await fn();
      await run("UPDATE tareas SET estado = 'lista', mensaje = ?, enlace = ?, resultado = ?, terminado_en = datetime('now') WHERE id = ?", r.mensaje, r.enlace ?? "", r.resultado === undefined ? null : JSON.stringify(r.resultado), id);
    } catch (e) {
      await run("UPDATE tareas SET estado = 'fallida', mensaje = ?, terminado_en = datetime('now') WHERE id = ?", errorLegible(e), id);
    }
  }));
  return id;
}

/** Un trabajo como lo ve la API. */
export type TareaApi = {
  id: number; marca: string | null; titulo: string; estado: Tarea["estado"]; mensaje: string; enlace: string; recurso: string;
  resultado: unknown; creado_en: string; terminado_en: string | null; pedido_por: { id: number; nombre: string; tipo: string } | null;
};
type FilaTarea = Omit<TareaApi, "resultado" | "pedido_por"> & { resultado: string | null; usuario_id: number | null; persona: string | null; tipo: string | null };
const SELECT_TAREA = `SELECT t.id, b.slug AS marca, t.titulo, t.estado, t.mensaje, t.enlace, t.recurso, t.resultado, t.creado_en, t.terminado_en,
  t.usuario_id, u.nombre AS persona, u.tipo FROM tareas t LEFT JOIN brands b ON b.id = t.brand_id LEFT JOIN usuarios u ON u.id = t.usuario_id`;
const aApi = (f: FilaTarea): TareaApi => ({
  id: f.id, marca: f.marca, titulo: f.titulo, estado: f.estado, mensaje: f.mensaje, enlace: f.enlace, recurso: f.recurso,
  resultado: json(f.resultado, null), creado_en: f.creado_en, terminado_en: f.terminado_en,
  pedido_por: f.usuario_id ? { id: f.usuario_id, nombre: f.persona ?? "", tipo: f.tipo ?? "persona" } : null,
});

export async function tareaApi(id: number): Promise<TareaApi | null> {
  const f = await get<FilaTarea>(`${SELECT_TAREA} WHERE t.id = ?`, id);
  return f ? aApi(f) : null;
}

/** Últimos trabajos, del más nuevo al más viejo. */
export async function listarTareasApi(f: { brandId?: number; estado?: string; usuarioId?: number; limite?: number }): Promise<TareaApi[]> {
  const where: string[] = [];
  const ps: (string | number)[] = [];
  const y = (cond: string, v: string | number) => {
    where.push(cond);
    ps.push(v);
  };
  if (f.brandId) y("t.brand_id = ?", f.brandId);
  if (f.estado) y("t.estado = ?", f.estado);
  if (f.usuarioId) y("t.usuario_id = ?", f.usuarioId);
  const filas = await all<FilaTarea>(`${SELECT_TAREA}${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY t.id DESC LIMIT ?`, ...ps, Math.min(200, f.limite ?? 50));
  return filas.map(aApi);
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
