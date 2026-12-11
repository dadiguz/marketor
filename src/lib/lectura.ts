/**
 * Tipos que comparten los proveedores (meta.ts, linkedin.ts) y las estadísticas (resultados.ts), sin dependencias:
 * lo que devuelve publicar y lo que se lee de un post publicado.
 */

/** Lo que deja publicar: el enlace público y el id del objeto en la red (para borrarlo o leer sus estadísticas). */
export type Publicado = { enlace: string; externoId: string | null };

/** Cifras de un post publicado. Lo que la red no da queda en null. */
export type Cifras = {
  reacciones: number | null;
  comentarios: number | null;
  compartidos: number | null;
  guardados: number | null;
  /** Personas distintas que lo vieron. */
  alcance: number | null;
  /** Veces que se vio (impresiones o vistas). */
  vistas: number | null;
  clics: number | null;
  /** Total de interacciones: el de la red si lo da; si no, reacciones + comentarios + compartidos + guardados. */
  interacciones: number | null;
};

/** Una lectura: las cifras, avisos para la persona (por ejemplo, que falta un permiso) y las métricas tal como llegaron. */
export type Lectura = Cifras & { avisos: string[]; metricas: Record<string, number>; omitidas: string[] };

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);

export function lectura(c: Partial<Record<keyof Cifras, unknown>>, extra: { avisos?: string[]; metricas?: Record<string, number>; omitidas?: string[] } = {}): Lectura {
  const r = {
    reacciones: num(c.reacciones), comentarios: num(c.comentarios), compartidos: num(c.compartidos), guardados: num(c.guardados),
    alcance: num(c.alcance), vistas: num(c.vistas), clics: num(c.clics),
  };
  const partes = [r.reacciones, r.comentarios, r.compartidos, r.guardados].filter((x): x is number => x !== null);
  return { ...r, interacciones: num(c.interacciones) ?? (partes.length ? partes.reduce((a, b) => a + b, 0) : null), avisos: extra.avisos ?? [], metricas: extra.metricas ?? {}, omitidas: extra.omitidas ?? [] };
}

/** 1234 → "1,234". */
export const cifra = (n: number | null | undefined) => (typeof n === "number" ? n.toLocaleString("es-MX") : "—");

/** Línea corta para listas: "12 reacciones · 3 comentarios · 450 de alcance" (lo que no hay se omite). */
export function lineaCorta(c: Pick<Cifras, "reacciones" | "comentarios" | "alcance">): string {
  const partes: string[] = [];
  if (c.reacciones !== null) partes.push(`${cifra(c.reacciones)} ${c.reacciones === 1 ? "reacción" : "reacciones"}`);
  if (c.comentarios !== null) partes.push(`${cifra(c.comentarios)} ${c.comentarios === 1 ? "comentario" : "comentarios"}`);
  if (c.alcance !== null) partes.push(`${cifra(c.alcance)} de alcance`);
  return partes.join(" · ");
}
