import { all, get, run } from "./db";
import { hoy, iso } from "./fechas";
import { autoEn, conexionesDe, publicarEnRed, puedePublicar } from "./cuentas";
import { renovarTokens } from "./linkedin";
import { refrescarRecientes } from "./resultados";
import type { Publicado } from "./lectura";
import { getPost, type Post } from "./posts";
import { REDES } from "./marca";
import type { Autor } from "./sesion";

/**
 * Publicación. Dos caminos: el botón "Publicar ahora" y el agendador, que cada minuto publica los posts
 * aprobados cuya hora ya llegó, solo en las redes donde la marca encendió la publicación automática.
 * Un post nunca se publica dos veces: antes de llamar a la red se marca el intento, y si la app se cae
 * a medias el post queda como "Falló" para que una persona revise la red antes de reintentar.
 */
type Publicador = (slug: string, p: Post) => Promise<Publicado>;
const g = globalThis as unknown as { __marketorPublicando?: Set<number>; __marketorAgenda?: ReturnType<typeof setInterval>; __marketorPublicador?: Publicador };
const enCurso = () => (g.__marketorPublicando ??= new Set<number>());

/** Solo para pruebas: reemplaza la llamada real a la red. */
export const usarPublicador = (p: Publicador | undefined) => (g.__marketorPublicador = p);

const auditar = (u: Autor, que: string, detalle: string) =>
  run("INSERT INTO audit_log (quien, que, detalle, usuario_id) VALUES (?, ?, ?, ?)", u.nombre, que, detalle, u.id);

/** El agendador publica a nombre de nadie. */
export const AGENDADOR: Autor = { nombre: "Agendador automático", id: null };

export async function publicar(postId: number, quien: Autor): Promise<{ ok: true; enlace: string } | { ok: false; error: string }> {
  const p = await getPost(postId);
  if (!p) return { ok: false, error: "Post no encontrado." };
  if (p.estado !== "aprobado") return { ok: false, error: "Solo se publican posts aprobados." };
  if (enCurso().has(p.id) || p.intento_en) return { ok: false, error: "Este post ya se está publicando." };
  const b = await get<{ slug: string }>("SELECT slug FROM brands WHERE id = ?", p.brand_id);
  if (!b || !puedePublicar(await conexionesDe(p.brand_id), p.red)) return { ok: false, error: `${REDES[p.red]} no está conectada para esta marca.` };

  // Reclamo atómico: si otro proceso (un despliegue nuevo, por ejemplo) ya lo tomó, no se publica dos veces.
  const tomado = await run("UPDATE posts SET intento_en = datetime('now') WHERE id = ? AND estado = 'aprobado' AND intento_en IS NULL", p.id);
  if (tomado.changes !== 1) return { ok: false, error: "Este post ya se está publicando." };
  enCurso().add(p.id);
  try {
    const { enlace, externoId } = await (g.__marketorPublicador ?? publicarEnRed)(b.slug, p);
    await run(
      "UPDATE posts SET estado = 'publicado', publicado_en = datetime('now','localtime'), publicado_por = ?, publicado_por_id = ?, enlace = ?, externo_id = ?, fecha = COALESCE(fecha, ?), error = NULL, intento_en = NULL, actualizado_en = datetime('now') WHERE id = ?",
      quien.nombre, quien.id, enlace || null, externoId || null, hoy(), p.id,
    );
    await auditar(quien, "post_publicado", `${p.id} en ${p.red}`);
    return { ok: true, enlace };
  } catch (e) {
    const error = `No se pudo publicar en ${REDES[p.red]}: ${e instanceof Error ? e.message : String(e)}`;
    await run("UPDATE posts SET estado = 'fallido', error = ?, intento_en = NULL, actualizado_en = datetime('now') WHERE id = ?", error, p.id);
    await auditar(quien, "publicacion_fallida", `${p.id}: ${error}`);
    return { ok: false, error };
  } finally {
    enCurso().delete(p.id);
  }
}

/** Posts aprobados cuya hora ya llegó (y no tienen más de un día de atraso), en redes con publicación automática. */
export async function vencidos(ahora = new Date()): Promise<Post[]> {
  const f = iso(ahora);
  const h = `${String(ahora.getHours()).padStart(2, "0")}:${String(ahora.getMinutes()).padStart(2, "0")}`;
  const ayer = new Date(ahora);
  ayer.setDate(ayer.getDate() - 1);
  const posts = await all<Post>(
    `SELECT * FROM posts WHERE estado = 'aprobado' AND propuesta_id IS NULL AND intento_en IS NULL AND fecha IS NOT NULL
       AND (fecha < ? OR (fecha = ? AND COALESCE(hora, '00:00') <= ?))
       AND (fecha > ? OR (fecha = ? AND COALESCE(hora, '00:00') >= ?))
     ORDER BY fecha, hora, id`,
    f, f, h, iso(ayer), iso(ayer), h,
  );
  const conexiones = new Map<number, Awaited<ReturnType<typeof conexionesDe>>>();
  const out: Post[] = [];
  for (const p of posts) {
    if (!conexiones.has(p.brand_id)) conexiones.set(p.brand_id, await conexionesDe(p.brand_id));
    if (autoEn(conexiones.get(p.brand_id) ?? null, p.red)) out.push(p);
  }
  return out;
}

/** Un intento sin cerrar por más de 10 minutos es de un proceso que ya no existe. */
const cerrarIntentosViejos = () =>
  run(
    "UPDATE posts SET estado = 'fallido', intento_en = NULL, error = 'La app se cerró mientras publicaba. Revisa en la red si el post salió antes de reintentar.' WHERE intento_en IS NOT NULL AND estado = 'aprobado' AND intento_en < datetime('now', '-10 minutes')",
  );

export async function tick() {
  await cerrarIntentosViejos();
  // Los tokens de LinkedIn duran 60 días: los que tienen refresh token se renuevan antes de vencer.
  await renovarTokens().catch(() => {});
  for (const p of await vencidos()) await publicar(p.id, AGENDADOR);
  // Cada 6 horas, las estadísticas de lo publicado en los últimos 30 días (en segundo plano, espaciado).
  refrescarRecientes();
}

/** Al arrancar: cierra los intentos que quedaron a medias y enciende el reloj. */
export async function iniciarAgenda() {
  await cerrarIntentosViejos();
  if (g.__marketorAgenda) clearInterval(g.__marketorAgenda);
  g.__marketorAgenda = setInterval(() => void tick().catch(() => {}), 60_000);
  g.__marketorAgenda.unref?.();
}
