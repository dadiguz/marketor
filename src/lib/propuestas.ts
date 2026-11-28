import { all, get, run } from "./db";
import { diaIso, hoy, sumar } from "./fechas";
import { redesDe, type Red } from "./marca";
import { borrarPost, type Post } from "./posts";

/**
 * Semana propuesta: Claude arma los posts de una semana y quedan aparte, sin tocar el calendario,
 * hasta que alguien los revisa y acepta. Solo hay una propuesta abierta por marca.
 */
export type Propuesta = { id: number; brand_id: number; semana: string; estado: "abierta" | "aceptada" | "descartada"; creado_por: string; creado_en: string };

export const lunesDe = (f: string) => sumar(f, 1 - diaIso(f));

/** Lunes de esta semana y de las siguientes. */
export const semanas = (cuantas = 8) => Array.from({ length: cuantas }, (_, i) => sumar(lunesDe(hoy()), i * 7));

export const propuestaAbierta = (brandId: number) => get<Propuesta>("SELECT * FROM propuestas WHERE brand_id = ? AND estado = 'abierta' ORDER BY id DESC LIMIT 1", brandId);

export const postsDePropuesta = (id: number) => all<Post>("SELECT * FROM posts WHERE propuesta_id = ? ORDER BY fecha, hora, id", id);

/** Días de esa semana, de mañana en adelante, en que una red publica y todavía no tiene post. */
export function huecosSemana(brandId: number, lunes: string): { fecha: string; hora: string; red: Red }[] {
  const ocupados = new Set(
    all<{ red: string; fecha: string }>("SELECT red, fecha FROM posts WHERE brand_id = ? AND fecha BETWEEN ? AND ? AND estado <> 'fallido'", brandId, lunes, sumar(lunes, 6)).map((p) => `${p.red}|${p.fecha}`),
  );
  const out: { fecha: string; hora: string; red: Red }[] = [];
  for (const cfg of redesDe(brandId).filter((r) => r.activa)) {
    for (let i = 0; i < 7; i++) {
      const f = sumar(lunes, i);
      if (f > hoy() && cfg.dias.includes(diaIso(f)) && !ocupados.has(`${cfg.red}|${f}`)) out.push({ fecha: f, hora: cfg.hora, red: cfg.red });
    }
  }
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

export function crearPropuesta(brandId: number, lunes: string, quien: string): number {
  return Number(run("INSERT INTO propuestas (brand_id, semana, creado_por) VALUES (?, ?, ?)", brandId, lunes, quien).lastInsertRowid);
}

/** Un topic vuelve a estar disponible si ya no le queda ningún post. */
const liberarTopic = (topicId: number | null) =>
  topicId && run("UPDATE topics SET estado = 'nuevo' WHERE id = ? AND estado = 'usado' AND NOT EXISTS (SELECT 1 FROM posts WHERE topic_id = ?)", topicId, topicId);

/** Quita un post de la propuesta (lo borra) y libera su topic. */
export function quitarDePropuesta(p: Post) {
  borrarPost(p.id);
  liberarTopic(p.topic_id);
}

/**
 * Acepta la propuesta: sus posts pasan al calendario en el día que tenían. Los que fallaron se borran.
 * En las redes que no piden aprobación quedan aprobados de una vez; en las demás, como borradores.
 */
export function aceptarPropuesta(pr: Propuesta): { calendarizados: number; aprobados: number } {
  const sinAprobacion = new Set(redesDe(pr.brand_id).filter((r) => !r.aprobacion).map((r) => r.red));
  let calendarizados = 0;
  let aprobados = 0;
  for (const p of postsDePropuesta(pr.id)) {
    if (p.estado === "fallido" || p.imagenes === 0) {
      quitarDePropuesta(p);
      continue;
    }
    const auto = p.estado === "borrador" && sinAprobacion.has(p.red);
    run("UPDATE posts SET propuesta_id = NULL, estado = ?, aprobado_por = COALESCE(aprobado_por, ?), actualizado_en = datetime('now') WHERE id = ?", auto ? "aprobado" : p.estado, auto ? "Automático (la red no pide aprobación)" : null, p.id);
    calendarizados++;
    if (auto || p.estado === "aprobado") aprobados++;
  }
  run("UPDATE propuestas SET estado = 'aceptada' WHERE id = ?", pr.id);
  return { calendarizados, aprobados };
}

/** Descarta la propuesta: borra sus posts y libera sus topics. */
export function descartarPropuesta(pr: Propuesta): number {
  const posts = postsDePropuesta(pr.id);
  posts.forEach(quitarDePropuesta);
  run("UPDATE propuestas SET estado = 'descartada' WHERE id = ?", pr.id);
  return posts.length;
}
