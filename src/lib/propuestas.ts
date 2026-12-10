import { all, get, run, insert } from "./db";
import { diaIso, hoy, sumar } from "./fechas";
import { redesDe, type Red } from "./marca";
import { borrarPost, POSTS_CON_PERSONAS, type Post } from "./posts";
import { COLUMNAS_RESPONSABLE, RESPONSABLE, type ConResponsable } from "./responsables";
import type { Autor } from "./sesion";

/**
 * Semana propuesta: Claude arma los posts de una semana y quedan aparte, sin tocar el calendario,
 * hasta que alguien los revisa y acepta. Solo hay una propuesta abierta por marca.
 */
export type Propuesta = { id: number; brand_id: number; semana: string; estado: "abierta" | "aceptada" | "descartada"; creado_por: string; creado_en: string; creado_por_id?: number | null; aceptada_por_id?: number | null; aceptada_en?: string | null; creador_nombre?: string | null; creador_foto?: string | null; creador_tipo?: string | null; asignado_id?: number | null } & ConResponsable;

export const lunesDe = (f: string) => sumar(f, 1 - diaIso(f));

/** Lunes de esta semana y de las siguientes. */
export const semanas = (cuantas = 8) => Array.from({ length: cuantas }, (_, i) => sumar(lunesDe(hoy()), i * 7));

export const propuestaAbierta = async (brandId: number) =>
  await get<Propuesta>(
    `SELECT pr.*, u.nombre AS creador_nombre, u.foto AS creador_foto, u.tipo AS creador_tipo, ${COLUMNAS_RESPONSABLE}
     FROM propuestas pr LEFT JOIN usuarios u ON u.id = pr.creado_por_id LEFT JOIN usuarios ur ON ur.id = ${RESPONSABLE("pr")}
     WHERE pr.brand_id = ? AND pr.estado = 'abierta' ORDER BY pr.id DESC LIMIT 1`,
    brandId,
  );

export const postsDePropuesta = async (id: number) => await all<Post>(`${POSTS_CON_PERSONAS} WHERE p.propuesta_id = ? ORDER BY p.fecha, p.hora, p.id`, id);

/** Días de esa semana, de mañana en adelante, en que una red publica y todavía no tiene post. */
export async function huecosSemana(brandId: number, lunes: string): Promise<{ fecha: string; hora: string; red: Red; }[]> {
  const ocupados = new Set(
    (await all<{ red: string; fecha: string; }>("SELECT red, fecha FROM posts WHERE brand_id = ? AND fecha BETWEEN ? AND ? AND estado <> 'fallido'",brandId,lunes,sumar(lunes,6))).map((p) => `${p.red}|${p.fecha}`),
  );
  const out: { fecha: string; hora: string; red: Red }[] = [];
  for (const cfg of (await redesDe(brandId)).filter((r) => r.activa)) {
    for (let i = 0; i < 7; i++) {
      const f = sumar(lunes, i);
      if (f > hoy() && cfg.dias.includes(diaIso(f)) && !ocupados.has(`${cfg.red}|${f}`)) out.push({ fecha: f, hora: cfg.hora, red: cfg.red });
    }
  }
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

export async function crearPropuesta(brandId: number, lunes: string, quien: Autor, asignado: number | null = null): Promise<number> {
  return await insert("INSERT INTO propuestas (brand_id, semana, creado_por, creado_por_id, asignado_id) VALUES (?, ?, ?, ?, ?)", brandId, lunes, quien.nombre, quien.id, asignado);
}

/** Un topic vuelve a estar disponible si ya no le queda ningún post. */
const liberarTopic = async (topicId: number | null) =>
  topicId && await run("UPDATE topics SET estado = 'nuevo' WHERE id = ? AND estado = 'usado' AND NOT EXISTS (SELECT 1 FROM posts WHERE topic_id = ?)", topicId, topicId);

/** Quita un post de la propuesta (lo borra) y libera su topic. */
export async function quitarDePropuesta(p: Post) {
  await borrarPost(p.id);
  await liberarTopic(p.topic_id);
}

/**
 * Acepta la propuesta: sus posts pasan al calendario en el día que tenían. Los que fallaron se borran.
 * En las redes que no piden aprobación quedan aprobados de una vez; en las demás, como borradores.
 * `enBorrador`: redes donde no se aprueba solo aunque no pidan aprobación (quien acepta no puede publicar y
 * ahí la marca publica sola lo aprobado). Si la semana tiene a alguien asignado, sus posts pasan a esa persona.
 */
export async function aceptarPropuesta(pr: Propuesta, quien: Autor, enBorrador: Set<Red> = new Set()): Promise<{ calendarizados: number; aprobados: number; enBorrador: number }> {
  const sinAprobacion = new Set((await redesDe(pr.brand_id)).filter((r) => !r.aprobacion).map((r) => r.red));
  let calendarizados = 0;
  let aprobados = 0;
  let retenidos = 0;
  for (const p of await postsDePropuesta(pr.id)) {
    if (p.estado === "fallido" || p.imagenes === 0) {
      await quitarDePropuesta(p);
      continue;
    }
    const retenido = p.estado === "borrador" && sinAprobacion.has(p.red) && enBorrador.has(p.red);
    const auto = p.estado === "borrador" && sinAprobacion.has(p.red) && !retenido;
    await run(
      "UPDATE posts SET propuesta_id = NULL, estado = ?, aprobado_por = COALESCE(aprobado_por, ?), asignado_id = COALESCE(?, asignado_id), actualizado_en = datetime('now') WHERE id = ?",
      auto ? "aprobado" : p.estado, auto ? "Automático (la red no pide aprobación)" : null, pr.asignado_id ?? null, p.id,
    );
    calendarizados++;
    if (retenido) retenidos++;
    if (auto || p.estado === "aprobado") aprobados++;
  }
  await run("UPDATE propuestas SET estado = 'aceptada', aceptada_por_id = ?, aceptada_en = datetime('now','localtime') WHERE id = ?", quien.id, pr.id);
  return { calendarizados, aprobados, enBorrador: retenidos };
}

/** Descarta la propuesta: borra sus posts y libera sus topics. */
export async function descartarPropuesta(pr: Propuesta): Promise<number> {
  const posts = await postsDePropuesta(pr.id);
  for (const p of posts) await quitarDePropuesta(p);
  await run("UPDATE propuestas SET estado = 'descartada' WHERE id = ?", pr.id);
  return posts.length;
}
