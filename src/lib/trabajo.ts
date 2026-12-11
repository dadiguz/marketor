import { get, json } from "./db";
import type { AccionTarea } from "./tareas";

/**
 * El trabajo de Claude sobre un post, como lo ve la página del post (el modal «Construyendo»): la generación del
 * post (el post está "generando") o una tarea con clave "post:<id>" (revisar, corregir una lámina, meter gol…).
 */
export type TrabajoPost = {
  /** "post": generación; "tarea": una tarea con su id. */
  clase: "post" | "tarea";
  id: number;
  titulo: string;
  estado: "corriendo" | "lista" | "fallida";
  etapa: string;
  /** 0–100, o null si la etapa no tiene medida. */
  progreso: number | null;
  /** El motivo real cuando falló. */
  error: string;
  /** Si «Reintentar» puede volver a pedirlo igual. */
  reintentable: boolean;
};

/** Título del modal según el trabajo. */
export function tituloDe(accion: AccionTarea | null, titulo: string): string {
  if (!accion) return titulo.replace(/:.*$/, "") || "Claude está trabajando";
  switch (accion.tipo) {
    case "revisar":
      return "Revisando la calidad";
    case "segunda_revision":
      return "Revisando los cambios";
    case "lamina":
      return `Corrigiendo la lámina ${accion.n}`;
    case "gol":
      return accion.gol ? "Metiendo el gol" : "Quitando el gol";
  }
}

type FilaTarea = { id: number; titulo: string; estado: TrabajoPost["estado"]; mensaje: string; etapa: string | null; progreso: number | null; accion: string | null };

const deTarea = (t: FilaTarea): TrabajoPost => {
  const accion = json<AccionTarea | null>(t.accion, null);
  return {
    clase: "tarea",
    id: t.id,
    titulo: tituloDe(accion, t.titulo),
    estado: t.estado,
    etapa: t.etapa ?? "",
    progreso: t.progreso,
    error: t.estado === "fallida" ? t.mensaje : "",
    reintentable: !!accion,
  };
};

const COLS = "id, titulo, estado, mensaje, etapa, progreso, accion";

/**
 * Lo que corre ahora sobre el post, o null. Con `seguir` (lo que la página ya estaba mirando) devuelve también cómo
 * terminó, para cerrar el modal o mostrar el error.
 */
export async function trabajoDePost(postId: number, seguir?: { clase: "post" | "tarea"; id: number }): Promise<TrabajoPost | null> {
  if (seguir?.clase === "tarea") {
    const t = await get<FilaTarea>(`SELECT ${COLS} FROM tareas WHERE id = ? AND clave = ?`, seguir.id, `post:${postId}`);
    if (t) return deTarea(t);
  }
  const p = await get<{ id: number; estado: string; etapa: string | null; progreso: number | null; error: string | null; topic_id: number | null }>(
    "SELECT id, estado, etapa, progreso, error, topic_id FROM posts WHERE id = ?",
    postId,
  );
  if (!p) return null;
  if (p.estado === "generando" || seguir?.clase === "post") {
    const estado = p.estado === "generando" ? "corriendo" : p.estado === "fallido" ? "fallida" : "lista";
    // Si ya terminó y no salió, puede haber una tarea corriendo después (no debería): se muestra el resultado de la generación.
    return {
      clase: "post",
      id: p.id,
      titulo: "Construyendo el post",
      estado,
      etapa: p.etapa ?? "",
      progreso: p.progreso,
      error: estado === "fallida" ? (p.error ?? "No se pudo generar.") : "",
      reintentable: !!p.topic_id,
    };
  }
  const t = await get<FilaTarea>(`SELECT ${COLS} FROM tareas WHERE clave = ? AND estado = 'corriendo' ORDER BY id DESC LIMIT 1`, `post:${postId}`);
  return t ? deTarea(t) : null;
}
