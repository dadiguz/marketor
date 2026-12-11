import fs from "node:fs";
import path from "node:path";
import { all, get, insert, run } from "../db";
import { esFecha, fechaLarga, hoy } from "../fechas";
import { REDES, redesDe, TIPOS, type Brand, type Red } from "../marca";
import { borrarPost, estadoDe, getPost, renderizar, siguienteHueco, type Post } from "../posts";
import { DisenoSchema, disenoDe, type Diseno } from "../plantillas";
import { ponerFotos } from "../stock";
import { aplicarPropuestas, cambiarGol, corregirLamina, descartarPropuesta, revisar, revisionDe } from "../revision";
import { esperarPosts, generarPosts } from "../generar";
import { MAX_PROPUESTAS, proponerPosts } from "../proponer";
import { lanzar, ocupado } from "../tareas";
import { tramo } from "../avance";
import { publicar } from "../agenda";
import { autoEn, avisoDePost, avisoPublicacion, borrarEnRed, conexionesDe, conGestion, cuentaPara, estadoPublicacion, type AvisoPublicacion } from "../cuentas";
import { actualizarResultado, hayQueLeer, leible, olvidarResultado, resultadoDe, resumenMarca, type Resultado } from "../resultados";
import { carpetaPost } from "../paths";
import { asignadoPara, esPersona, responsableApi } from "../responsables";
import { auditar, conOcupado, ErrorServicio, exigirClaude, hace, marcaPorId, noOcupado, SIN_PUBLICAR, type Quien } from "./comun";

/**
 * Posts: lo que hacen la pantalla y la API. Cada función recibe quién lo hace y la marca, y devuelve datos;
 * los mensajes para la persona los arma la acción de pantalla (sin cambiar los que ya había).
 */

const EDITABLE = "Solo se pueden aplicar cambios a un borrador. Regresa el post a borrador primero.";
const GENERANDO = "Espera a que termine de generarse.";

export const esRed = (r: string): r is Red => r in REDES;

/** El post, si es de esa marca; si no, 404. */
export async function postDe(b: Brand, id: number): Promise<Post> {
  const p = await getPost(id);
  if (!p || p.brand_id !== b.id) throw new ErrorServicio("Post no encontrado.", 404);
  return p;
}

/** El post y su marca, por id (para la API). */
export async function postYMarca(id: number): Promise<{ p: Post; b: Brand }> {
  const p = await getPost(id);
  if (!p) throw new ErrorServicio("Post no encontrado.", 404);
  return { p, b: await marcaPorId(p.brand_id) };
}

/** En esa red la marca publica sola lo aprobado (publicación automática encendida y cuenta conectada). */
export async function publicaSola(brandId: number, red: Red): Promise<boolean> {
  return autoEn(await conexionesDe(brandId), red);
}

/** Por qué un post aprobado con fecha no saldrá solo (null si sale solo o no está agendado). */
export async function avisoPublicacionDe(b: Brand, p: Post): Promise<AvisoPublicacion | null> {
  return avisoDePost(p, await conexionesDe(b.id), b);
}

/**
 * Redes donde lo que genera o acepta quien no puede publicar queda en borrador: las que no piden aprobación
 * y donde la marca publica sola. Con permiso de publicar, ninguna.
 */
export async function redesRetenidas(yo: Quien, brandId: number): Promise<Set<Red>> {
  const out = new Set<Red>();
  if (yo.puedePublicar) return out;
  for (const r of ["facebook", "instagram", "linkedin"] as Red[]) if (await publicaSola(brandId, r)) out.add(r);
  return out;
}

/** Regla de publicar: sin el permiso, nada puede terminar en una red sin que una persona intervenga. */
async function exigirPublicarSiSale(yo: Quien, p: Post, que: string) {
  if (!yo.puedePublicar && (await publicaSola(p.brand_id, p.red))) {
    throw new ErrorServicio(`${SIN_PUBLICAR} En ${REDES[p.red]} esta marca publica sola lo aprobado, así que ${que} lo publicaría.`, 403);
  }
}

/** Quién cambió el post por última vez y hace cuánto, para el aviso de versión. */
async function ultimoCambio(id: number): Promise<string> {
  const r = await get<{ quien: string; minutos: number }>(
    `SELECT COALESCE(u.nombre, a.quien) AS quien, CAST(extract(epoch FROM (datetime('now')::timestamp - a.fecha::timestamp)) / 60 AS INTEGER) AS minutos
     FROM audit_log a LEFT JOIN usuarios u ON u.id = a.usuario_id
     WHERE a.que IN ('post_editado', 'propuesta_aplicada', 'lamina_corregida', 'gol_metido', 'gol_quitado') AND (a.detalle = ? OR a.detalle LIKE ?)
     ORDER BY a.id DESC LIMIT 1`,
    String(id),
    `${id}:%`,
  );
  return r ? `${r.quien} cambió este post ${hace(r.minutos)}` : "Este post cambió mientras lo tenías abierto";
}

/** 409 si la versión que trae quien edita ya no es la actual. */
async function exigirVersion(p: Post, version: number | undefined, para = "guardar") {
  if (version === undefined || version === p.version) return;
  throw new ErrorServicio(`${await ultimoCambio(p.id)}; recarga para ver la versión actual (${p.version}) antes de ${para}.`, 409);
}

/* ---------- Lectura ---------- */

const archivo = (p: Pick<Post, "id" | "actualizado_en">, nombre: string, w?: number) =>
  `/api/v1/archivo/posts/${p.id}/${nombre}?v=${encodeURIComponent(p.actualizado_en)}${w ? `&w=${w}` : ""}`;

type Persona = { id: number; nombre: string } | null;
const persona = (id: number | null, nombre: string | null | undefined): Persona => (id ? { id, nombre: nombre ?? "" } : null);

/** Un post como lo ve la API: con sus imágenes, su versión, quién lo tiene y si Claude lo está trabajando. */
export async function postApi(p: Post, completo = true) {
  const e = estadoDe(p);
  const rev = revisionDe(p.revision_json);
  const asignado = p.asignado_id ? await get<{ nombre: string }>("SELECT nombre FROM usuarios WHERE id = ?", p.asignado_id) : undefined;
  const marca = (await get<{ slug: string }>("SELECT slug FROM brands WHERE id = ?", p.brand_id))?.slug ?? null;
  const enCurso = await ocupado(`post:${p.id}`);
  const base = {
    id: p.id,
    marca,
    red: p.red,
    idioma: p.idioma,
    tipo: p.tipo,
    pilar_id: p.pillar_id,
    topic_id: p.topic_id,
    titulo: p.titulo,
    copy: p.copy,
    estado: p.estado,
    estado_texto: e.label,
    fecha: p.fecha,
    hora: p.hora,
    version: p.version,
    gol: !!p.gol,
    propuesta_id: p.propuesta_id,
    error: p.error,
    enlace: p.enlace,
    /** Id de lo publicado en la red (post de la página, medio de Instagram o urn de LinkedIn). */
    externo_id: p.externo_id,
    calificacion: rev && !rev.error ? rev.calificacion : null,
    imagenes: Array.from({ length: p.imagenes }, (_, i) => ({ n: i + 1, url: archivo(p, `${i + 1}.jpg`), miniatura: archivo(p, `${i + 1}.jpg`, 480) })),
    creado_por: persona(p.creado_por_id, p.creador_nombre) ?? (p.creado_por ? { id: null, nombre: p.creado_por } : null),
    asignado: persona(p.asignado_id, asignado?.nombre),
    /** Quién lo tiene: su asignado o, si no hay, el responsable de la marca, quien la creó o quien lo pidió. */
    responsable: responsableApi(p),
    aprobado_por: persona(p.aprobado_por_id, p.aprobador_nombre) ?? (p.aprobado_por ? { id: null, nombre: p.aprobado_por } : null),
    aprobado_en: p.aprobado_en,
    publicado_por: persona(p.publicado_por_id, p.publicador_nombre) ?? (p.publicado_por ? { id: null, nombre: p.publicado_por } : null),
    publicado_en: p.publicado_en,
    ocupado: enCurso ? { tarea: enCurso.id, titulo: enCurso.titulo, pedido_por: enCurso.persona } : null,
    creado_en: p.creado_en,
    actualizado_en: p.actualizado_en,
  };
  if (!completo) return base;
  const marcaB = marca ? await marcaPorId(p.brand_id) : null;
  const c = await conexionesDe(p.brand_id);
  const motivo = estadoPublicacion(c, p.red);
  const aviso = marcaB ? avisoPublicacion(motivo, marcaB, p.red) : null;
  return {
    ...base,
    /**
     * Si al llegar su fecha y hora saldría solo (con la cuenta y la publicación automática de la marca), y si no, por qué:
     * sin_cuenta, sin_ig, auto_apagado, vencida o sin_soporte. Dice lo de la red aunque el post todavía no esté aprobado.
     */
    publicacion: { automatica: motivo === "ok", motivo: motivo === "ok" ? null : motivo, aviso: aviso?.texto ?? null },
    diseno: disenoDe(p.diseno_json),
    carrusel_pdf: fs.existsSync(path.join(carpetaPost(p.id), "carrusel.pdf")) ? archivo(p, "carrusel.pdf") : null,
    paquete: p.imagenes ? `/api/v1/posts/${p.id}/paquete` : null,
    revision: rev,
  };
}

export type FiltroPosts = { estado?: string; red?: string; desde?: string; hasta?: string; asignado?: number; limite?: number };

/** Posts de la marca (sin los de una semana propuesta sin aceptar), por fecha. */
export async function listarPosts(b: Brand, f: FiltroPosts = {}) {
  const where = ["p.brand_id = ?", "p.propuesta_id IS NULL"];
  const ps: (string | number)[] = [b.id];
  const y = (cond: string, v: string | number) => {
    where.push(cond);
    ps.push(v);
  };
  if (f.estado) y("p.estado = ?", f.estado);
  if (f.red) y("p.red = ?", f.red);
  if (f.desde) y("p.fecha >= ?", f.desde);
  if (f.hasta) y("p.fecha <= ?", f.hasta);
  if (f.asignado) y("p.asignado_id = ?", f.asignado);
  const ids = await all<{ id: number }>(
    `SELECT p.id FROM posts p WHERE ${where.join(" AND ")} ORDER BY (p.fecha IS NULL), p.fecha, p.hora, p.id LIMIT ?`,
    ...ps,
    Math.max(1, Math.min(500, f.limite ?? 200)),
  );
  const out = [];
  for (const { id } of ids) {
    const p = await getPost(id);
    if (p) out.push(await postApi(p, false));
  }
  return out;
}

/* ---------- Crear ---------- */

export type DatosPost = { titulo?: string; copy?: string; tipo?: string; pilar?: number | null; fecha?: string | null; hora?: string | null; diseno?: unknown };

/** Post nuevo hecho a mano, en el siguiente día libre de su red (o en la fecha que se pida). */
export async function crearPostManual(yo: Quien, b: Brand, red: string, datos: DatosPost = {}): Promise<number> {
  if (!esRed(red)) throw new ErrorServicio("Elige una red.");
  const cfg = (await redesDe(b.id)).find((r) => r.red === red);
  const tipo = datos.tipo ?? "empresa";
  if (!(tipo in TIPOS)) throw new ErrorServicio("Elige un tipo de post.");
  if (datos.fecha && !esFecha(datos.fecha)) throw new ErrorServicio("La fecha no es válida.");
  if (datos.hora && !/^\d{2}:\d{2}$/.test(datos.hora)) throw new ErrorServicio("La hora no es válida.");
  const diseno = datos.diseno === undefined ? DisenoSchema.parse({ laminas: [{ tipo: "portada", titulo: "Escribe aquí el *titular*" }] }) : disenoValido(datos.diseno);
  const hueco = datos.fecha ? { fecha: datos.fecha, hora: datos.hora || cfg?.hora || "10:00" } : datos.fecha === null ? null : await siguienteHueco(b.id, red);
  const id = await insert(
    "INSERT INTO posts (brand_id, red, idioma, tipo, titulo, copy, pillar_id, diseno_json, fecha, hora, creado_por, creado_por_id, asignado_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    b.id, red, cfg?.idioma ?? "es", tipo, (datos.titulo ?? "").slice(0, 80) || "Post nuevo", datos.copy ?? "", datos.pilar ?? null, JSON.stringify(diseno),
    hueco?.fecha ?? null, hueco?.hora ?? null, yo.nombre, yo.id, await asignadoPara(yo.id, b.id),
  );
  try {
    const { diseno: listo } = await ponerFotos(diseno, id);
    if (JSON.stringify(listo) !== JSON.stringify(diseno)) await run("UPDATE posts SET diseno_json = ? WHERE id = ?", JSON.stringify(listo), id);
    await renderizar(id, b, listo);
  } catch {
    /* sin Chrome: el post queda sin imagen y el editor lo avisa */
  }
  await auditar(yo, "post_creado", String(id));
  return id;
}

function disenoValido(crudo: unknown): Diseno {
  const parsed = DisenoSchema.safeParse(crudo);
  if (!parsed.success) throw new ErrorServicio(`Imagen: ${parsed.error.issues[0].message} (${parsed.error.issues[0].path.join(" › ")})`);
  if (parsed.data.laminas.some((l) => l.foto === "buscar" && !l.busqueda)) throw new ErrorServicio("Para buscar una foto en el banco, escribe qué buscar (en inglés).");
  return parsed.data;
}

/** Genera un post por red desde un topic. Devuelve los ids (ya existen, "generando") y la tarea que espera a que terminen. */
export async function generarDesdeTopic(yo: Quien, b: Brand, topicId: number, redes: Red[], gol: boolean): Promise<{ ids: number[]; tarea: number }> {
  if (!redes.length) throw new ErrorServicio("Marca al menos una red.");
  if (redes.some((r) => !esRed(r))) throw new ErrorServicio("Red no válida.");
  await exigirClaude();
  if (!(await get("SELECT 1 FROM topics WHERE id = ? AND brand_id = ?", topicId, b.id))) throw new ErrorServicio("Topic no encontrado.", 404);
  const ids = await generarPosts(b, topicId, redes, yo, undefined, gol, await redesRetenidas(yo, b.id));
  await auditar(yo, "posts_generados", `topic ${topicId}: ${redes.join(", ")}`);
  const tarea = await lanzar({ brandId: b.id, usuarioId: yo.id, titulo: `Generar ${ids.length} post(s)`, recurso: `topic:${topicId}` }, async () => {
    const r = await esperarPosts(ids);
    if (!r.listos) throw new Error("Los posts no se pudieron generar. Ábrelos en Posts para ver el motivo.");
    return {
      mensaje: `${r.listos} post(s) listos para revisar.${r.fallidos ? ` ${r.fallidos} no se pudieron generar.` : ""}`,
      enlace: ids.length === 1 ? `/marcas/${b.slug}/posts/${ids[0]}` : `/marcas/${b.slug}/posts`,
      resultado: { posts: ids, listos: r.listos, fallidos: r.fallidos },
    };
  });
  return { ids, tarea };
}

const frase = (r: { fallidos: number; topicsNuevos: number; sinTopic: number }) =>
  `${r.fallidos ? ` ${r.fallidos} no se pudieron generar.` : ""}${r.topicsNuevos ? ` Claude propuso ${r.topicsNuevos} topic(s) nuevo(s) para completar.` : ""}${r.sinTopic ? ` Faltaron temas para ${r.sinTopic}.` : ""}`;

/** Propone posts: tantos temas como se pidan, cada uno en las redes dadas. Corre en segundo plano. */
export async function proponerPostsDe(yo: Quien, b: Brand, cuantos: number, redes: Red[], gol: boolean): Promise<number> {
  if (!Number.isInteger(cuantos) || cuantos < 1 || cuantos > MAX_PROPUESTAS) throw new ErrorServicio(`Escribe cuántos temas, de 1 a ${MAX_PROPUESTAS}.`);
  if (!redes.length) throw new ErrorServicio("Marca al menos una red.");
  if (redes.some((r) => !esRed(r))) throw new ErrorServicio("Red no válida.");
  await exigirClaude();
  return await conOcupado(() =>
    lanzar({ brandId: b.id, usuarioId: yo.id, titulo: `Proponer posts: ${cuantos} tema(s) en ${redes.length} red(es)`, clave: `proponer:${b.id}`, recurso: `marca:${b.slug}` }, async () => {
      const antes = (await get<{ m: number }>("SELECT COALESCE(MAX(id), 0) AS m FROM posts"))?.m ?? 0;
      const r = await proponerPosts(b, Array.from({ length: cuantos }, () => ({ redes })), yo, undefined, gol, await redesRetenidas(yo, b.id));
      await auditar(yo, "posts_propuestos", `${r.posts} posts`);
      if (!r.posts) throw new Error(r.fallidos ? "Los posts no se pudieron generar. Ábrelos en Posts para ver el motivo." : "No se encontraron temas para proponer. Intenta de nuevo más tarde.");
      const posts = (await all<{ id: number }>("SELECT id FROM posts WHERE brand_id = ? AND id > ? AND creado_por_id IS NOT DISTINCT FROM ? AND propuesta_id IS NULL ORDER BY id", b.id, antes, yo.id)).map((x) => x.id);
      return { mensaje: `${r.posts} post(s) listos para revisar.${frase(r)}`, enlace: `/marcas/${b.slug}/posts`, resultado: { ...r, listos: r.posts, posts } };
    }),
  );
}

/* ---------- Editar ---------- */

/**
 * Guarda los cambios de un post. Con `version`, solo si nadie lo cambió desde entonces (409 si sí).
 * Lo que no viene se queda como está. La imagen se vuelve a dibujar si cambió su diseño.
 */
export async function editarPost(yo: Quien, b: Brand, id: number, c: DatosPost, version?: number): Promise<{ cambioImagen: boolean; sinFoto: number }> {
  const p = await postDe(b, id);
  if (p.estado === "generando") throw new ErrorServicio(GENERANDO, 409);
  await noOcupado(`post:${id}`);
  await exigirVersion(p, version);
  if (p.estado === "aprobado") await exigirPublicarSiSale(yo, p, "cambiarlo");
  const fecha = c.fecha === undefined ? p.fecha : c.fecha || null;
  const hora = c.hora === undefined ? p.hora : c.hora || null;
  if (fecha && !esFecha(fecha)) throw new ErrorServicio("La fecha no es válida.");
  if (hora && !/^\d{2}:\d{2}$/.test(hora)) throw new ErrorServicio("La hora no es válida.");
  const tipo = c.tipo ?? p.tipo;
  if (!(tipo in TIPOS)) throw new ErrorServicio("Elige un tipo de post.");
  const copy = c.copy ?? p.copy;
  const actual = disenoDe(p.diseno_json);
  const pedido = c.diseno === undefined ? actual : disenoValido(c.diseno);
  const { diseno, sinFoto } = c.diseno === undefined ? { diseno: actual, sinFoto: 0 } : await ponerFotos(pedido, id);
  const cambioImagen = JSON.stringify(diseno) !== JSON.stringify(actual) || p.imagenes === 0;
  const r = await run(
    "UPDATE posts SET titulo = ?, copy = ?, tipo = ?, pillar_id = ?, fecha = ?, hora = ?, diseno_json = ?, actualizado_en = datetime('now') WHERE id = ? AND version = ?",
    (c.titulo === undefined ? p.titulo : c.titulo.slice(0, 80)) || "Sin título", copy, tipo, c.pilar === undefined ? p.pillar_id : c.pilar, fecha, fecha ? hora || "10:00" : null, JSON.stringify(diseno), id, p.version,
  );
  // Alguien guardó mientras se buscaban las fotos.
  if (r.changes !== 1) throw new ErrorServicio(`${await ultimoCambio(id)}; recarga para ver la versión actual antes de guardar.`, 409);
  if (cambioImagen) await renderizar(id, b, diseno);
  // La revisión anterior y sus propuestas ya no corresponden a este post.
  if (cambioImagen || copy !== p.copy) await run("UPDATE posts SET revision_json = NULL WHERE id = ?", id);
  await auditar(yo, "post_editado", String(id));
  return { cambioImagen, sinFoto };
}

/** Aprueba, regresa a borrador o marca como publicado (a mano). Devuelve el mensaje para la persona. */
export async function cambiarEstadoPost(yo: Quien, b: Brand, id: number, a: "aprobado" | "borrador" | "publicado", version?: number): Promise<string> {
  const p = await postDe(b, id);
  if (p.estado === "generando") throw new ErrorServicio(GENERANDO, 409);
  await noOcupado(`post:${id}`);
  await exigirVersion(p, version, a === "aprobado" ? "aprobar" : "cambiarlo");
  if (a === "aprobado") {
    if (!p.copy.trim()) throw new ErrorServicio("No se puede aprobar: el post no tiene texto.");
    if (!p.imagenes) throw new ErrorServicio("No se puede aprobar: el post no tiene imagen. Guárdalo para generarla.");
    await exigirPublicarSiSale(yo, p, "aprobarlo");
    const r = await run(
      "UPDATE posts SET estado = 'aprobado', aprobado_por = ?, aprobado_por_id = ?, aprobado_en = datetime('now','localtime'), error = NULL, intento_en = NULL, actualizado_en = datetime('now') WHERE id = ? AND version = ? AND estado <> 'generando'",
      yo.nombre, yo.id, id, p.version,
    );
    if (r.changes !== 1) throw new ErrorServicio(`${await ultimoCambio(id)}; recarga para ver la versión actual antes de aprobar.`, 409);
  } else if (a === "publicado") {
    await run("UPDATE posts SET estado = 'publicado', publicado_en = datetime('now','localtime'), publicado_por = ?, publicado_por_id = ?, fecha = COALESCE(fecha, ?), error = NULL, intento_en = NULL, actualizado_en = datetime('now') WHERE id = ?", `${yo.nombre} (a mano)`, yo.id, hoy(), id);
  } else {
    await run("UPDATE posts SET estado = 'borrador', aprobado_por = NULL, aprobado_por_id = NULL, aprobado_en = NULL, publicado_por_id = NULL, publicado_en = NULL, publicado_por = NULL, enlace = NULL, externo_id = NULL, error = NULL, intento_en = NULL, actualizado_en = datetime('now') WHERE id = ?", id);
    await olvidarResultado(id);
  }
  await auditar(yo, `post_${a}`, String(id));
  const fresco = (await getPost(id))!;
  const aviso = a === "aprobado" ? await avisoPublicacionDe(b, fresco) : null;
  return a === "aprobado" ? (fresco.fecha ? `Aprobado y agendado: ${fechaLarga(fresco.fecha)} a las ${fresco.hora}.${aviso ? ` ${aviso.texto}` : ""}` : "Aprobado. Ponle fecha para agendarlo.") : a === "publicado" ? "Marcado como publicado." : "Regresó a borrador.";
}

/** Publica ya en la red (solo con permiso de publicar). */
export async function publicarPost(yo: Quien, b: Brand, id: number): Promise<{ enlace: string }> {
  if (!yo.puedePublicar) throw new ErrorServicio(SIN_PUBLICAR, 403);
  await postDe(b, id);
  await noOcupado(`post:${id}`);
  const r = await publicar(id, yo);
  if (!r.ok) throw new ErrorServicio(r.error, 409);
  return { enlace: r.enlace };
}

/**
 * Borra de la red lo publicado (solo con permiso de publicar) y el post vuelve a borrador para reusarlo. Si la red dice
 * que ya no existía, cuenta como borrado. Si la red no deja borrarlo, el post no cambia y sale el error.
 */
export async function borrarDeRedPost(yo: Quien, b: Brand, id: number): Promise<{ resultado: "borrado" | "no_existia"; red: Red; cuenta: string | null }> {
  if (!yo.puedePublicar) throw new ErrorServicio(SIN_PUBLICAR, 403);
  const p = await postDe(b, id);
  if (p.estado !== "publicado") throw new ErrorServicio("Solo se puede borrar de la red un post publicado.", 409);
  if (!conGestion(p.red)) throw new ErrorServicio(`Marketor no borra en ${REDES[p.red]}: bórralo en la red y regrésalo a borrador.`, 409);
  if (!p.externo_id && !p.enlace) throw new ErrorServicio("Este post se marcó como publicado a mano: no se sabe cuál es en la red. Bórralo en la red y regrésalo a borrador.", 409);
  await noOcupado(`post:${id}`);
  const conexiones = await conexionesDe(b.id);
  const cuenta = cuentaPara(conexiones, p.red);
  if (!cuenta) throw new ErrorServicio(`${b.nombre} no tiene cuenta de ${REDES[p.red]} asignada: no se puede borrar desde Marketor.`, 409);
  let resultado: "borrado" | "no_existia";
  try {
    resultado = await borrarEnRed(p);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await auditar(yo, "borrar_de_red_fallido", `${id} en ${p.red}: ${msg}`);
    throw new ErrorServicio(`No se pudo borrar de ${REDES[p.red]}: ${msg}`, 409);
  }
  await run(
    "UPDATE posts SET estado = 'borrador', aprobado_por = NULL, aprobado_por_id = NULL, aprobado_en = NULL, publicado_por_id = NULL, publicado_en = NULL, publicado_por = NULL, enlace = NULL, externo_id = NULL, error = NULL, intento_en = NULL, actualizado_en = datetime('now') WHERE id = ?",
    id,
  );
  await olvidarResultado(id);
  await auditar(yo, "post_borrado_de_red", `${id} en ${p.red} (${cuenta})${resultado === "no_existia" ? ": ya no existía en la red" : ""}`);
  return { resultado, red: p.red, cuenta };
}

/**
 * La última lectura de las estadísticas del post. Con `actualizar` la lee de nuevo en la red; con "si_vieja", solo si
 * nunca se leyó o tiene más de una hora.
 */
export async function resultadosPost(b: Brand, id: number, actualizar: boolean | "si_vieja" = false): Promise<Resultado | null> {
  const p = await postDe(b, id);
  if (!leible(p)) return null;
  const r = await resultadoDe(id);
  if (actualizar === true || (actualizar === "si_vieja" && hayQueLeer(r))) return actualizarResultado(id);
  return r;
}

/** Resumen de la marca: lo publicado en los últimos 30 días por interacción y los totales por red. */
export const resultadosMarca = (b: Brand, dias = 30) => resumenMarca(b.id, dias);

/** Vuelve a pedirle el post a Claude con el mismo topic, red y fecha. El post nuevo tiene otro id. */
export async function regenerarPost(yo: Quien, b: Brand, id: number): Promise<number> {
  const p = await postDe(b, id);
  if (!p.topic_id) throw new ErrorServicio("Este post no viene de un topic; edítalo a mano.");
  await noOcupado(`post:${id}`);
  await exigirClaude();
  const [nuevo] = await generarPosts(b, p.topic_id, [p.red], yo, undefined, !!p.gol, await redesRetenidas(yo, b.id));
  await run("UPDATE posts SET fecha = ?, hora = ?, asignado_id = COALESCE(?, asignado_id) WHERE id = ?", p.fecha, p.hora, p.asignado_id, nuevo);
  await borrarPost(id);
  await auditar(yo, "post_regenerado", `${id} → ${nuevo}`);
  return nuevo;
}

export async function eliminarPost(yo: Quien, b: Brand, id: number) {
  await postDe(b, id);
  await noOcupado(`post:${id}`);
  await borrarPost(id);
  await auditar(yo, "post_eliminado", String(id));
}

/** Elimina varios. Los que Claude está trabajando se saltan. */
export async function eliminarPosts(yo: Quien, b: Brand, ids: number[]): Promise<{ eliminados: number[]; ocupados: number[] }> {
  const eliminados: number[] = [];
  const ocupados: number[] = [];
  for (const id of ids.filter((x) => Number.isInteger(x)).slice(0, 500)) {
    const p = await getPost(id);
    if (!p || p.brand_id !== b.id) continue;
    if (await ocupado(`post:${id}`)) {
      ocupados.push(id);
      continue;
    }
    await borrarPost(id);
    eliminados.push(id);
  }
  if (eliminados.length) await auditar(yo, "posts_eliminados", String(eliminados.length));
  return { eliminados, ocupados };
}

/** Asigna el post a una persona (o a nadie). Un agente puede asignar a una persona, nunca a sí mismo. */
export async function asignarPost(yo: Quien, b: Brand, id: number, usuarioId: number | null) {
  await postDe(b, id);
  if (usuarioId !== null && !(await esPersona(usuarioId))) throw new ErrorServicio("Solo se asigna a personas.");
  await run("UPDATE posts SET asignado_id = ? WHERE id = ?", usuarioId, id);
  await auditar(yo, "post_asignado", `${id}:${usuarioId ?? "nadie"}`);
}

/** Asigna varios posts de la marca a una persona (o a nadie). Devuelve cuántos cambiaron. */
export async function asignarPosts(yo: Quien, b: Brand, ids: number[], usuarioId: number | null): Promise<number> {
  if (usuarioId !== null && !(await esPersona(usuarioId))) throw new ErrorServicio("Solo se asigna a personas.");
  const validos = ids.filter((x) => Number.isInteger(x)).slice(0, 500);
  if (!validos.length) return 0;
  const r = await run(
    `UPDATE posts SET asignado_id = ? WHERE brand_id = ? AND id IN (${validos.map(() => "?").join(",")}) AND asignado_id IS DISTINCT FROM ?`,
    usuarioId, b.id, ...validos, usuarioId,
  );
  if (r.changes) await auditar(yo, "posts_asignados", `${r.changes}:${usuarioId ?? "nadie"}`);
  return r.changes;
}

/* ---------- Claude sobre un post ---------- */

/** Calificación en palabras para el aviso: " Nueva calificación: 8/10, 2 observación(es)." */
export const nuevaNota = (r: { calificacion: number; observaciones: unknown[]; error?: string }) =>
  r.error ? " La revisión de calidad no se pudo hacer." : ` Nueva calificación: ${r.calificacion}/10${r.observaciones.length ? `, ${r.observaciones.length} observación(es)` : ", sin observaciones"}.`;

/** Revisión de calidad. Con `corregir`, a un borrador se le aplican las correcciones; aprobado o publicado solo se revisa. */
export async function revisarPost(yo: Quien, b: Brand, id: number, corregir: boolean): Promise<number> {
  const p = await postDe(b, id);
  if (p.estado === "generando") throw new ErrorServicio(GENERANDO, 409);
  await exigirClaude();
  const arreglar = corregir && (p.estado === "borrador" || p.estado === "fallido");
  return await conOcupado(() =>
    lanzar({ brandId: b.id, usuarioId: yo.id, titulo: `Revisar calidad: ${p.titulo || "post"}`, clave: `post:${id}`, accion: { tipo: "revisar", corregir } }, async () => {
      const r = await revisar(b, id, arreglar);
      if (r.error) throw new Error(r.error);
      return {
        mensaje: `Calificación ${r.calificacion}/10.${r.corregidas ? ` Se aplicaron ${r.corregidas} corrección(es).` : ""}${r.propuestas?.length ? ` ${r.propuestas.length} propuesta(s) de cambio.` : " Sin propuestas."}`,
        enlace: `/marcas/${b.slug}/posts/${id}`,
        resultado: { post: id, calificacion: r.calificacion, corregidas: r.corregidas, propuestas: r.propuestas?.length ?? 0 },
      };
    }),
  );
}

function exigirEditable(p: Post) {
  if (p.estado !== "borrador" && p.estado !== "fallido") throw new ErrorServicio(EDITABLE, 409);
}

/** Aplica propuestas de la revisión (o todas las pendientes) y lanza la segunda revisión. */
export async function aplicarPropuestasPost(yo: Quien, b: Brand, id: number, cuales: string[] | "todas", version?: number): Promise<{ aplicadas: number; sinFoto: number; tarea: number | null }> {
  const p = await postDe(b, id);
  exigirEditable(p);
  await noOcupado(`post:${id}`);
  await exigirVersion(p, version, "aplicar cambios");
  const r = await aplicarPropuestas(b, id, cuales);
  if (!r.aplicadas) throw new ErrorServicio("Esa propuesta ya no se puede aplicar. Revisa de nuevo para obtener propuestas al día.", 409);
  await auditar(yo, "propuesta_aplicada", `${id}:${cuales === "todas" ? "todas" : cuales.join(",")}`);
  // Segunda revisión con el post ya cambiado: la calificación y las propuestas quedan al día solas.
  const tarea = await lanzar({ brandId: b.id, usuarioId: yo.id, titulo: `Segunda revisión: ${p.titulo || "post"}`, clave: `post:${id}`, accion: { tipo: "segunda_revision" } }, async () => {
    const rev = await revisar(b, id, false);
    if (rev.error) throw new Error(rev.error);
    return { mensaje: nuevaNota(rev).trim(), enlace: `/marcas/${b.slug}/posts/${id}`, resultado: { post: id, calificacion: rev.calificacion } };
  }).catch(() => null);
  return { ...r, tarea };
}

export async function descartarPropuestaPost(yo: Quien, b: Brand, id: number, cual: string) {
  await postDe(b, id);
  if (!(await descartarPropuesta(id, cual))) throw new ErrorServicio("Esa propuesta ya no está pendiente.", 409);
  await auditar(yo, "propuesta_descartada", `${id}:${cual}`);
}

/** Rehace una lámina con un comentario. Las demás no cambian. */
export async function corregirLaminaPost(yo: Quien, b: Brand, id: number, n: number, comentario: string): Promise<number> {
  const p = await postDe(b, id);
  exigirEditable(p);
  if (!Number.isInteger(n) || n < 1 || n > Math.max(1, p.imagenes, disenoDe(p.diseno_json).laminas.length)) throw new ErrorServicio("Esa lámina no existe.", 404);
  const c = comentario.trim().slice(0, 1000);
  if (c.length < 3) throw new ErrorServicio("Escribe qué quieres que cambie en esta lámina.");
  await exigirClaude();
  return await conOcupado(() =>
    lanzar({ brandId: b.id, usuarioId: yo.id, titulo: `Corregir lámina ${n}: ${p.titulo || "post"}`, clave: `post:${id}`, accion: { tipo: "lamina", n, comentario: c } }, async () => {
      const r = await tramo(0, 75, () => corregirLamina(b, id, n, c));
      await auditar(yo, "lamina_corregida", `${id}:${n}`);
      // Segunda revisión: la calificación se pone al día con la lámina nueva (solo propone, no cambia nada).
      const rev = await tramo(75, 100, () => revisar(b, id, false));
      return { mensaje: `${r.queCambio}${r.sinFoto ? " No se encontró foto; prueba pidiendo otra." : ""}${nuevaNota(rev)}`, enlace: `/marcas/${b.slug}/posts/${id}`, resultado: { post: id, lamina: n, calificacion: rev.error ? null : rev.calificacion } };
    }),
  );
}

/** Pone o quita el "gol": Claude reescribe el texto para mencionar (o dejar de mencionar) a la marca. */
export async function meterGolPost(yo: Quien, b: Brand, id: number, gol: boolean): Promise<number> {
  const p = await postDe(b, id);
  exigirEditable(p);
  if (!p.copy.trim()) throw new ErrorServicio("El post todavía no tiene texto.");
  await exigirClaude();
  return await conOcupado(() =>
    lanzar({ brandId: b.id, usuarioId: yo.id, titulo: `${gol ? "Meter gol" : "Quitar el gol"}: ${p.titulo || "post"}`, clave: `post:${id}`, accion: { tipo: "gol", gol } }, async () => {
      const que = await tramo(0, 40, () => cambiarGol(b, id, gol));
      await auditar(yo, gol ? "gol_metido" : "gol_quitado", String(id));
      const rev = await tramo(40, 100, () => revisar(b, id, false));
      return { mensaje: `${que}${nuevaNota(rev)}`, enlace: `/marcas/${b.slug}/posts/${id}`, resultado: { post: id, gol } };
    }),
  );
}

/** Espera a que un post termine de generarse (para la API, tras regenerar). */
export async function tareaDeEspera(yo: Quien, b: Brand, ids: number[], titulo: string): Promise<number> {
  return await lanzar({ brandId: b.id, usuarioId: yo.id, titulo, recurso: ids.length === 1 ? `post:${ids[0]}` : "" }, async () => {
    const r = await esperarPosts(ids);
    if (!r.listos) throw new Error("Los posts no se pudieron generar. Ábrelos en Posts para ver el motivo.");
    return { mensaje: `${r.listos} post(s) listos para revisar.`, enlace: ids.length === 1 ? `/marcas/${b.slug}/posts/${ids[0]}` : `/marcas/${b.slug}/posts`, resultado: { posts: ids, listos: r.listos, fallidos: r.fallidos } };
  });
}
