import { all, get, json, run, type SqlParam } from "./db";
import { conGestion, leerEnRed } from "./cuentas";
import { getPost, type Post } from "./posts";
import type { Cifras } from "./lectura";
import type { Red } from "./marca";

/**
 * Estadísticas de lo publicado: la última lectura de cada post vive en post_resultados. Se lee al abrir el post si
 * la lectura tiene más de una hora, con el botón "Actualizar" y, cada 6 horas, el agendador lee lo publicado en los
 * últimos 30 días, de uno en uno y espaciado, sin detener la publicación.
 */

export const CIFRAS = ["reacciones", "comentarios", "compartidos", "guardados", "alcance", "vistas", "clics", "interacciones"] as const;

export type Resultado = Cifras & {
  post_id: number;
  red: Red;
  avisos: string[];
  /** Métricas que la red no dio (deprecadas o que no aplican). */
  omitidas: string[];
  metricas: Record<string, number>;
  /** Error del último intento, si falló (las cifras son las de la última lectura buena). */
  error: string | null;
  /** Última lectura buena, en hora local ("AAAA-MM-DD HH:MM:SS"), o null si nunca se pudo leer. */
  leido_en: string | null;
  /** El último intento tiene más de una hora. */
  viejo: boolean;
};

type Fila = Record<(typeof CIFRAS)[number], number | null> & {
  post_id: number; red: Red; metricas_json: string; avisos_json: string; error: string | null; leido_local: string | null; viejo: number;
};

const SELECT = `SELECT r.*, datetime(r.leido_en, 'localtime') AS leido_local, (r.intentado_en < datetime('now', '-1 hour')) AS viejo FROM post_resultados r`;

function deFila(f: Fila): Resultado {
  const m = json<{ valores?: Record<string, number>; omitidas?: string[] }>(f.metricas_json, {});
  return {
    post_id: f.post_id, red: f.red,
    reacciones: f.reacciones, comentarios: f.comentarios, compartidos: f.compartidos, guardados: f.guardados,
    alcance: f.alcance, vistas: f.vistas, clics: f.clics, interacciones: f.interacciones,
    avisos: json<string[]>(f.avisos_json, []), omitidas: m.omitidas ?? [], metricas: m.valores ?? {},
    error: f.error, leido_en: f.leido_local, viejo: !!f.viejo,
  };
}

export async function resultadoDe(postId: number): Promise<Resultado | null> {
  const f = await get<Fila>(`${SELECT} WHERE r.post_id = ?`, postId);
  return f ? deFila(f) : null;
}

/** Las lecturas de varios posts (para listas). */
export async function resultadosDe(ids: number[]): Promise<Map<number, Resultado>> {
  if (!ids.length) return new Map();
  const filas = await all<Fila>(`${SELECT} WHERE r.post_id IN (${ids.map(() => "?").join(",")})`, ...ids);
  return new Map(filas.map((f) => [f.post_id, deFila(f)]));
}

/** ¿Hay que leerla de nuevo? Si nunca se leyó o el último intento tiene más de una hora. */
export const hayQueLeer = (r: Resultado | null) => !r || r.viejo;

/** Se puede leer: publicado, en una red que Marketor gestiona y con algo con qué encontrarlo en la red. */
export const leible = (p: Pick<Post, "estado" | "red" | "enlace" | "externo_id">) => p.estado === "publicado" && conGestion(p.red) && !!(p.externo_id || p.enlace);

const g = globalThis as unknown as { __marketorLeyendo?: Map<number, Promise<Resultado | null>>; __marketorResultados?: { ultimo: number; corriendo: boolean } };
const leyendo = () => (g.__marketorLeyendo ??= new Map());

/**
 * Lee las estadísticas en la red y guarda la lectura. Si falla, las cifras anteriores se quedan y se guarda el error.
 * Si ya se está leyendo ese post, espera esa misma lectura.
 */
export function actualizarResultado(postId: number): Promise<Resultado | null> {
  const enCurso = leyendo().get(postId);
  if (enCurso) return enCurso;
  const tarea = (async () => {
    const p = await getPost(postId);
    if (!p || !leible(p)) return null;
    try {
      const l = await leerEnRed(p);
      const valores: SqlParam[] = CIFRAS.map((k) => l[k]);
      await run(
        `INSERT INTO post_resultados (post_id, red, ${CIFRAS.join(", ")}, metricas_json, avisos_json, error, leido_en, intentado_en)
         VALUES (?, ?, ${CIFRAS.map(() => "?").join(", ")}, ?, ?, NULL, datetime('now'), datetime('now'))
         ON CONFLICT (post_id) DO UPDATE SET red = excluded.red, ${CIFRAS.map((k) => `${k} = excluded.${k}`).join(", ")},
           metricas_json = excluded.metricas_json, avisos_json = excluded.avisos_json, error = NULL, leido_en = excluded.leido_en, intentado_en = excluded.intentado_en`,
        p.id, p.red, ...valores, JSON.stringify({ valores: l.metricas, omitidas: l.omitidas }), JSON.stringify(l.avisos),
      );
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      await run(
        `INSERT INTO post_resultados (post_id, red, error, intentado_en) VALUES (?, ?, ?, datetime('now'))
         ON CONFLICT (post_id) DO UPDATE SET error = excluded.error, intentado_en = excluded.intentado_en`,
        p.id, p.red, error,
      );
    }
    return resultadoDe(p.id);
  })().finally(() => leyendo().delete(postId));
  leyendo().set(postId, tarea);
  return tarea;
}

/** Al borrar de la red o regresar a borrador, la lectura ya no aplica. */
export const olvidarResultado = (postId: number) => run("DELETE FROM post_resultados WHERE post_id = ?", postId);

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SEIS_HORAS = 6 * 3_600_000;

/**
 * Lo llama el agendador cada minuto; corre a lo más cada 6 horas y no lo detiene: en segundo plano lee, de uno en uno
 * y con 3 segundos entre cada uno, lo publicado en los últimos 30 días cuya lectura tiene más de 6 horas (hasta 200).
 * Si una red pide esperar por exceso de solicitudes, se detiene hasta la siguiente vuelta.
 */
export function refrescarRecientes(pausa = 3000) {
  const e = (g.__marketorResultados ??= { ultimo: 0, corriendo: false });
  if (e.corriendo || Date.now() - e.ultimo < SEIS_HORAS) return;
  e.corriendo = true;
  e.ultimo = Date.now();
  void (async () => {
    const posts = await all<{ id: number }>(
      `SELECT p.id FROM posts p LEFT JOIN post_resultados r ON r.post_id = p.id
       WHERE p.estado = 'publicado' AND p.red IN ('facebook', 'instagram', 'linkedin') AND (p.externo_id IS NOT NULL OR p.enlace IS NOT NULL)
         AND p.publicado_en >= datetime('now', 'localtime', '-30 days') AND (r.post_id IS NULL OR r.intentado_en < datetime('now', '-6 hours'))
       ORDER BY p.publicado_en DESC LIMIT 200`,
    );
    for (const { id } of posts) {
      const r = await actualizarResultado(id).catch(() => null);
      if (r?.error && /exceso de solicitudes|esperar por exceso/i.test(r.error)) break;
      await esperar(pausa);
    }
  })()
    .catch(() => {})
    .finally(() => (e.corriendo = false));
}

/* ---------- Resumen por marca ---------- */

export type FilaResumen = Pick<Post, "id" | "red" | "titulo" | "publicado_en" | "enlace" | "imagenes" | "actualizado_en"> & { resultado: Resultado | null };
export type TotalRed = Cifras & { red: Red; posts: number; leidos: number };

const suma = (xs: (number | null)[]) => (xs.some((x) => x !== null) ? xs.reduce<number>((a, b) => a + (b ?? 0), 0) : null);

/** Lo publicado en los últimos `dias` días, de más a menos interacciones, y los totales por red. */
export async function resumenMarca(brandId: number, dias = 30): Promise<{ posts: FilaResumen[]; totales: TotalRed[]; dias: number }> {
  const filas = await all<Omit<FilaResumen, "resultado">>(
    `SELECT p.id, p.red, p.titulo, p.publicado_en, p.enlace, p.imagenes, p.actualizado_en FROM posts p
     LEFT JOIN post_resultados r ON r.post_id = p.id
     WHERE p.brand_id = ? AND p.estado = 'publicado' AND p.propuesta_id IS NULL AND p.red IN ('facebook', 'instagram', 'linkedin')
       AND (p.externo_id IS NOT NULL OR p.enlace IS NOT NULL) AND p.publicado_en >= datetime('now', 'localtime', ?)
     ORDER BY COALESCE(r.interacciones, -1) DESC, p.publicado_en DESC`,
    brandId, `-${dias} days`,
  );
  const res = await resultadosDe(filas.map((f) => f.id));
  const posts = filas.map((f) => ({ ...f, resultado: res.get(f.id) ?? null }));
  const redes = [...new Set(posts.map((p) => p.red))];
  const totales = redes.map((red): TotalRed => {
    const de = posts.filter((p) => p.red === red);
    const rs = de.map((p) => p.resultado).filter((r): r is Resultado => !!r && !!r.leido_en);
    const t = Object.fromEntries(CIFRAS.map((k) => [k, suma(rs.map((r) => r[k]))])) as Cifras;
    return { red, posts: de.length, leidos: rs.length, ...t };
  });
  totales.sort((a, b) => (b.interacciones ?? -1) - (a.interacciones ?? -1));
  return { posts, totales, dias };
}
