import { all, get, insert, run } from "../db";
import { TIPOS, type Brand } from "../marca";
import { DAILYDEV, leerFuentes, POR_LECTURA, refDeX, urlPublica, X_USD_POR_POST } from "../fuentes";
import { MAX_PROPUESTAS, proponerTopics } from "../proponer";
import { getSecret } from "../secrets";
import { lanzar } from "../tareas";
import { auditar, conOcupado, ErrorServicio, exigirClaude, marcaPorId, type Quien } from "./comun";

/** Topics y fuentes: lo que hacen la pantalla y la API. */

export type Topic = {
  id: number; brand_id: number; titulo: string; notas: string; tipo: string; pillar_id: number | null; source_id: number | null; url: string;
  estado: "nuevo" | "usado" | "descartado"; creado_por: string; creado_por_id: number | null; creado_en: string;
};

export async function topicYMarca(id: number): Promise<{ t: Topic; b: Brand }> {
  const t = await get<Topic>("SELECT * FROM topics WHERE id = ?", id);
  if (!t) throw new ErrorServicio("Topic no encontrado.", 404);
  return { t, b: await marcaPorId(t.brand_id) };
}

/** Un topic como lo ve la API. */
export async function topicApi(t: Topic) {
  const extra = await get<{ fuente: string | null; persona: string | null; posts: number }>(
    `SELECT (SELECT nombre FROM sources WHERE id = ?) AS fuente, (SELECT nombre FROM usuarios WHERE id = ?) AS persona,
       (SELECT COUNT(*) FROM posts WHERE topic_id = ?) AS posts`,
    t.source_id, t.creado_por_id, t.id,
  );
  return {
    id: t.id, titulo: t.titulo, notas: t.notas, tipo: t.tipo, pilar_id: t.pillar_id, url: t.url, estado: t.estado,
    fuente: t.source_id ? { id: t.source_id, nombre: extra?.fuente ?? "" } : null,
    creado_por: t.creado_por_id ? { id: t.creado_por_id, nombre: extra?.persona ?? t.creado_por } : t.creado_por ? { id: null, nombre: t.creado_por } : null,
    posts: extra?.posts ?? 0,
    creado_en: t.creado_en,
  };
}

export async function listarTopics(b: Brand, estado?: string, limite = 200) {
  if (estado && !["nuevo", "usado", "descartado"].includes(estado)) throw new ErrorServicio("estado: nuevo, usado o descartado.");
  const filas = await all<Topic>(
    `SELECT * FROM topics WHERE brand_id = ?${estado ? " AND estado = ?" : ""} ORDER BY id DESC LIMIT ?`,
    ...(estado ? [b.id, estado] : [b.id]),
    Math.max(1, Math.min(500, limite)),
  );
  return Promise.all(filas.map(topicApi));
}

export type DatosTopic = { titulo: string; notas?: string; tipo: string; pilar?: number | null; url?: string };

export async function crearTopic(yo: Quien, b: Brand, d: DatosTopic): Promise<number> {
  const titulo = d.titulo.trim();
  const url = (d.url ?? "").trim();
  if (!titulo) throw new ErrorServicio("Escribe el tema.");
  if (url && !urlPublica(url)) throw new ErrorServicio("El enlace debe ser una dirección pública que empiece con http.");
  if (!(d.tipo in TIPOS)) throw new ErrorServicio("Elige un tipo de post.");
  if (d.pilar && !(await get("SELECT 1 FROM pillars WHERE id = ? AND brand_id = ?", d.pilar, b.id))) throw new ErrorServicio("Ese pilar no es de esta marca.");
  const id = await insert(
    "INSERT INTO topics (brand_id, titulo, notas, tipo, pillar_id, url, creado_por, creado_por_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    b.id, titulo.slice(0, 200), (d.notas ?? "").trim(), d.tipo, d.pilar || null, url, yo.nombre, yo.id,
  );
  await auditar(yo, "topic_creado", String(id));
  return id;
}

export async function estadoTopic(yo: Quien, b: Brand, id: number, estado: "nuevo" | "descartado") {
  const r = await run("UPDATE topics SET estado = ? WHERE id = ? AND brand_id = ?", estado, id, b.id);
  if (!r.changes) throw new ErrorServicio("Topic no encontrado.", 404);
  await auditar(yo, estado === "descartado" ? "topic_descartado" : "topic_restaurado", String(id));
}

/** Claude busca en la web, cruza con las fuentes guardadas y deja topics propuestos. Corre en segundo plano. */
export async function proponerTopicsDe(yo: Quien, b: Brand, cuantos: number): Promise<number> {
  await exigirClaude();
  if (!Number.isInteger(cuantos) || cuantos < 1 || cuantos > MAX_PROPUESTAS) throw new ErrorServicio(`Escribe cuántos topics proponer, de 1 a ${MAX_PROPUESTAS}.`);
  return await conOcupado(() =>
    lanzar({ brandId: b.id, usuarioId: yo.id, titulo: `Proponer ${cuantos} topic(s)`, clave: `proponer:${b.id}`, recurso: `marca:${b.slug}` }, async () => {
      const antes = (await get<{ m: number }>("SELECT COALESCE(MAX(id), 0) AS m FROM topics"))?.m ?? 0;
      const r = await proponerTopics(b, cuantos, yo);
      await auditar(yo, "topics_propuestos", `${b.slug}:${r.topics}`);
      if (!r.topics) throw new Error("Claude buscó pero no encontró temas nuevos con una fuente clara. Intenta de nuevo más tarde.");
      const topics = (await all<{ id: number }>("SELECT id FROM topics WHERE brand_id = ? AND id > ? AND guid LIKE 'prop:%' ORDER BY id", b.id, antes)).map((x) => x.id);
      return {
        mensaje: `${r.topics} topic(s) propuestos con ${r.busquedas} búsqueda(s) en la web.${r.cruzados ? ` ${r.cruzados} también aparece(n) en tus fuentes.` : ""}${r.fuentesNuevas.length ? ` Fuentes nuevas: ${r.fuentesNuevas.join(", ")}.` : ""}`,
        enlace: `/marcas/${b.slug}/topics`,
        resultado: { topics, busquedas: r.busquedas, fuentes_nuevas: r.fuentesNuevas },
      };
    }),
  );
}

/* ---------- Fuentes ---------- */

type Fuente = { id: number; brand_id: number; nombre: string; tipo: string; url: string; activa: number; ultima_lectura: string | null; ultimo_error: string | null };

/** Lo que cuesta, como mucho, leer una vez una fuente de X (US$). */
export const COSTO_X = POR_LECTURA * X_USD_POR_POST;

export async function listarFuentes(b: Brand) {
  const fs = await all<Fuente>("SELECT id, brand_id, nombre, tipo, url, activa, ultima_lectura, ultimo_error FROM sources WHERE brand_id = ? ORDER BY id", b.id);
  return fs.map((f) => ({ ...f, activa: !!f.activa, costo_por_lectura_usd: f.tipo === "x" ? Number(COSTO_X.toFixed(2)) : 0 }));
}

export async function fuenteYMarca(id: number): Promise<{ f: Fuente; b: Brand }> {
  const f = await get<Fuente>("SELECT id, brand_id, nombre, tipo, url, activa, ultima_lectura, ultimo_error FROM sources WHERE id = ?", id);
  if (!f) throw new ErrorServicio("Fuente no encontrada.", 404);
  return { f, b: await marcaPorId(f.brand_id) };
}

export type DatosFuente = { tipo: string; valor: string; nombre?: string; dailydev?: string };

/**
 * Agrega una fuente. RSS y daily.dev se leen de una vez (`lectura`); X no, porque cobra por lectura.
 * Si la lectura falla, la fuente queda agregada y `lectura.errores` dice por qué.
 */
export async function agregarFuente(yo: Quien, b: Brand, d: DatosFuente): Promise<{ id: number; tipo: string; lectura: { nuevos: number; errores: string[] } | null }> {
  const tipo = d.tipo.trim();
  const valor = d.valor.trim();
  let nombre = (d.nombre ?? "").trim();
  let url: string;
  if (tipo === "rss") {
    if (!urlPublica(valor)) throw new ErrorServicio("Pega la dirección del RSS (debe empezar con http).");
    url = valor;
    nombre ||= new URL(valor).hostname.replace(/^www\./, "");
  } else if (tipo === "dailydev") {
    const que = (d.dailydev ?? "").trim();
    if (!(await getSecret("dailydev_token"))) throw new ErrorServicio("Primero agrega tu token de daily.dev en Ajustes.", 409);
    if (que === "tag") {
      const tag = valor.replace(/^#/, "").toLowerCase();
      if (!/^[a-z0-9.+#-]{1,40}$/.test(tag)) throw new ErrorServicio("Escribe el tag de daily.dev, por ejemplo “ai” o “react”.");
      url = `tag/${tag}`;
      nombre ||= `daily.dev: #${tag}`;
    } else if (que in DAILYDEV) {
      url = que;
      nombre ||= `daily.dev: ${DAILYDEV[que as keyof typeof DAILYDEV]}`;
    } else throw new ErrorServicio("Elige qué leer de daily.dev.");
  } else if (tipo === "x") {
    if (!(await getSecret("x_bearer"))) throw new ErrorServicio("Primero agrega el Bearer Token de X en Ajustes.", 409);
    const ref = refDeX(valor);
    if (!ref) throw new ErrorServicio("Pega el enlace de una lista de X o escribe una cuenta, por ejemplo @usuario.");
    url = ref;
    nombre ||= ref.startsWith("lista/") ? `X: lista ${ref.slice(6)}` : `X: @${ref.slice(7)}`;
  } else throw new ErrorServicio("Elige el tipo de fuente.");
  if (await get("SELECT 1 FROM sources WHERE brand_id = ? AND url = ?", b.id, url)) throw new ErrorServicio("Esa fuente ya está agregada.", 409);
  const id = await insert("INSERT INTO sources (brand_id, nombre, tipo, url) VALUES (?, ?, ?, ?)", b.id, nombre, tipo, url);
  await auditar(yo, "fuente_agregada", `${b.slug}: ${nombre}`);
  // X cobra por lectura: no se lee al agregar, solo cuando alguien lo pide.
  if (tipo === "x") return { id, tipo, lectura: null };
  return { id, tipo, lectura: await leerFuentes(b.id, id, yo) };
}

export async function quitarFuente(yo: Quien, b: Brand, id: number) {
  const r = await run("DELETE FROM sources WHERE id = ? AND brand_id = ?", id, b.id);
  if (!r.changes) throw new ErrorServicio("Fuente no encontrada.", 404);
  await auditar(yo, "fuente_quitada", `${b.slug}: ${id}`);
}

/**
 * Lee las fuentes de la marca (o solo una). Una fuente de X cobra por lectura: hay que confirmar el costo
 * (`confirmarCosto`), si no responde 409 con lo que costaría.
 */
export async function leerFuentesDe(yo: Quien, b: Brand, soloId: number | undefined, confirmarCosto: boolean): Promise<{ nuevos: number; errores: string[] }> {
  if (soloId) {
    const f = await get<{ tipo: string }>("SELECT tipo FROM sources WHERE id = ? AND brand_id = ?", soloId, b.id);
    if (!f) throw new ErrorServicio("Fuente no encontrada.", 404);
    if (f.tipo === "x" && !confirmarCosto) throw new ErrorServicio(`X cobra por cada post leído (hasta US$${COSTO_X.toFixed(2)} estimado por lectura). Para leerla, confirma el costo.`, 409);
  } else if (!confirmarCosto && (await get("SELECT 1 FROM sources WHERE brand_id = ? AND activa = 1 AND tipo = 'x'", b.id))) {
    throw new ErrorServicio(`Esta marca tiene fuentes de X, y X cobra por cada post leído (hasta US$${COSTO_X.toFixed(2)} estimado por fuente). Confirma el costo o lee solo las fuentes sin costo.`, 409);
  }
  return await leerFuentes(b.id, soloId, yo);
}

/** Lee todas las fuentes que no cobran por lectura (RSS y daily.dev). */
export async function leerGratis(yo: Quien, b: Brand): Promise<{ nuevos: number; errores: string[] }> {
  const ids = await all<{ id: number }>("SELECT id FROM sources WHERE brand_id = ? AND activa = 1 AND tipo <> 'x'", b.id);
  let nuevos = 0;
  const errores: string[] = [];
  for (const { id } of ids) {
    const r = await leerFuentes(b.id, id, yo);
    nuevos += r.nuevos;
    errores.push(...r.errores);
  }
  return { nuevos, errores };
}
