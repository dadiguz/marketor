import { all, get, run } from "../db";
import { deIso, diaIso, fechaLarga, hoy, iso, sumar } from "../fechas";
import { REDES, redesDe, type Brand, type Red } from "../marca";
import { getPost } from "../posts";
import { proponerPosts } from "../proponer";
import {
  aceptarPropuesta, crearPropuesta, descartarPropuesta, huecosSemana, postsDePropuesta, propuestaAbierta, quitarDePropuesta, semanas, type Propuesta,
} from "../propuestas";
import { lanzar } from "../tareas";
import { asignadoAl, esPersona, responsableApi } from "../responsables";
import { auditar, conOcupado, ErrorServicio, exigirClaude, type Quien } from "./comun";
import { listarPosts, postApi, redesRetenidas } from "./posts";

/**
 * Calendario y semana propuesta: lo que hacen la pantalla y la API. Solo hay una propuesta abierta por marca;
 * sus posts quedan fuera del calendario hasta que alguien la acepta.
 */

const SEMANAS = 12;
const ABIERTA = "Ya hay una propuesta de semana abierta. Acéptala o descártala antes de pedir otra.";
const NO_HAY = "No hay una propuesta abierta.";

const frase = (r: { fallidos: number; topicsNuevos: number; sinTopic: number }) =>
  `${r.fallidos ? ` ${r.fallidos} no se pudieron generar.` : ""}${r.topicsNuevos ? ` Claude propuso ${r.topicsNuevos} topic(s) nuevo(s) para completar.` : ""}${r.sinTopic ? ` Faltaron temas para ${r.sinTopic}.` : ""}`;

/* ---------- Lectura ---------- */

/** El mes en el calendario: sus posts (ya en el calendario), los que no tienen fecha y los días sin post. */
export async function calendarioDe(b: Brand, mes: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new ErrorServicio("mes: usa el formato AAAA-MM.");
  const desde = `${mes}-01`;
  const d = deIso(desde);
  const hasta = iso(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  const posts = await listarPosts(b, { desde, hasta, limite: 500 });
  const sinFecha = await all<{ id: number }>("SELECT id FROM posts WHERE brand_id = ? AND propuesta_id IS NULL AND fecha IS NULL AND estado <> 'publicado' ORDER BY id", b.id);
  const cadencia = (await redesDe(b.id)).filter((r) => r.activa);
  // Días del mes, de mañana en adelante, en que una red publica y no tiene post.
  const ocupados = new Set(posts.filter((p) => p.estado !== "fallido").map((p) => `${p.red}|${p.fecha}`));
  const huecos: { fecha: string; red: Red; hora: string }[] = [];
  for (let f = desde; f <= hasta; f = sumar(f, 1)) {
    if (f <= hoy()) continue;
    for (const c of cadencia) if (c.dias.includes(diaIso(f)) && !ocupados.has(`${c.red}|${f}`)) huecos.push({ fecha: f, red: c.red, hora: c.hora });
  }
  const pr = await propuestaAbierta(b.id);
  return {
    mes,
    desde,
    hasta,
    posts,
    sin_fecha: await Promise.all(sinFecha.map(async ({ id }) => postApi((await getPost(id))!, false))),
    huecos,
    cadencia,
    propuesta_abierta: pr ? { id: pr.id, semana: pr.semana } : null,
  };
}

/** Semanas que se pueden proponer (esta y las siguientes) y los días que les faltan. */
export async function semanasDe(b: Brand) {
  const pr = await propuestaAbierta(b.id);
  return {
    propuesta_abierta: pr ? { id: pr.id, semana: pr.semana } : null,
    semanas: await Promise.all(semanas(SEMANAS).map(async (lunes) => ({ lunes, titulo: `Semana del ${fechaLarga(lunes).toLowerCase()}`, huecos: await huecosSemana(b.id, lunes) }))),
  };
}

/** La propuesta como la ve la API: sus posts, quién la pidió, quién la tiene y si Claude sigue armándola. */
export async function propuestaApi(b: Brand, pr: Propuesta) {
  const posts = await postsDePropuesta(pr.id);
  const asignado = pr.asignado_id ? await get<{ nombre: string }>("SELECT nombre FROM usuarios WHERE id = ?", pr.asignado_id) : undefined;
  const armando = !!(await get("SELECT 1 FROM tareas WHERE clave = ? AND estado = 'corriendo'", `proponer:${b.id}`));
  const listos = posts.filter((p) => p.estado !== "generando" && p.estado !== "fallido" && p.imagenes > 0);
  return {
    id: pr.id,
    marca: b.slug,
    semana: pr.semana,
    estado: pr.estado,
    armando,
    generando: posts.filter((p) => p.estado === "generando").length,
    listos: listos.length,
    creado_por: pr.creado_por_id ? { id: pr.creado_por_id, nombre: pr.creador_nombre ?? pr.creado_por } : { id: null, nombre: pr.creado_por },
    asignado: pr.asignado_id ? { id: pr.asignado_id, nombre: asignado?.nombre ?? "" } : null,
    responsable: responsableApi(pr),
    creado_en: pr.creado_en,
    posts: await Promise.all(posts.map((p) => postApi(p, false))),
  };
}

/** Un agente debe decir qué propuesta revisó para aceptarla o descartarla (422 si no). */
function exigirPropuestaAgente(yo: Quien, id: number | undefined, que: string) {
  if (yo.agente && id === undefined) throw new ErrorServicio(`propuesta: manda el id de la propuesta que revisaste para ${que}la.`, 422);
}

/** La propuesta abierta, o 404. Con `id`, 409 si la abierta ya es otra (para no aceptar algo que no se revisó). */
export async function abiertaDe(b: Brand, id?: number): Promise<Propuesta> {
  const pr = await propuestaAbierta(b.id);
  if (!pr) throw new ErrorServicio(NO_HAY, 404);
  if (id !== undefined && id !== pr.id) throw new ErrorServicio(`La propuesta abierta ya es otra (${pr.id}); revísala antes de seguir.`, 409);
  return pr;
}

/* ---------- Proponer ---------- */

/**
 * Propone una semana: un post por cada día de esa semana que toca publicar y está vacío. Usa los topics sin usar
 * y propone los que falten. Corre en segundo plano. La semana queda de quien la pide (o de `asignarA`).
 */
export async function proponerSemana(yo: Quien, b: Brand, lunes: string, gol: boolean, asignarA?: number | null): Promise<{ propuesta: number; tarea: number; posts: number }> {
  if (!semanas(SEMANAS).includes(lunes)) throw new ErrorServicio("Elige la semana que quieres proponer.");
  if (await propuestaAbierta(b.id)) throw new ErrorServicio(ABIERTA, 409);
  const faltan = await huecosSemana(b.id, lunes);
  if (!faltan.length) throw new ErrorServicio("Esa semana ya tiene todos sus posts, o no le quedan días por delante.");
  await exigirClaude();
  const asignado = await asignadoAl(yo.id, b.id, asignarA);
  const id = await crearPropuesta(b.id, lunes, yo, asignado);
  try {
    const tarea = await conOcupado(() =>
      lanzar({ brandId: b.id, usuarioId: yo.id, titulo: `Proponer semana del ${fechaLarga(lunes).toLowerCase()}: ${faltan.length} post(s)`, clave: `proponer:${b.id}`, recurso: `semana:${id}` }, async () => {
        try {
          const r = await proponerPosts(b, faltan.map((h) => ({ redes: [h.red], fecha: h.fecha, hora: h.hora })), yo, id, gol);
          await auditar(yo, "semana_propuesta", `${r.posts} posts`);
          // Los posts de la semana son de quien tiene la semana.
          if (asignado !== null) await run("UPDATE posts SET asignado_id = ? WHERE propuesta_id = ?", asignado, id);
          if (!r.posts && !r.fallidos) throw new Error("No se encontraron temas para proponer. Intenta de nuevo más tarde.");
          const posts = (await postsDePropuesta(id)).map((p) => p.id);
          return {
            mensaje: `La propuesta está lista: ${r.posts} post(s) para revisar.${frase(r)} Nada entra al calendario hasta que la aceptes.`,
            enlace: `/marcas/${b.slug}/calendario/propuesta`,
            resultado: { propuesta: id, posts, listos: r.posts, fallidos: r.fallidos },
          };
        } catch (e) {
          // Sin posts no queda nada que revisar: la propuesta se cierra para poder pedir otra.
          if (!(await postsDePropuesta(id)).length) await descartarPropuesta({ id } as Propuesta);
          throw e;
        }
      }),
    );
    return { propuesta: id, tarea, posts: faltan.length };
  } catch (e) {
    await descartarPropuesta({ id } as Propuesta);
    throw e;
  }
}

/* ---------- Aceptar, descartar, quitar ---------- */

async function sinGenerando(pr: Propuesta, mensaje: string) {
  if ((await postsDePropuesta(pr.id)).some((p) => p.estado === "generando")) throw new ErrorServicio(mensaje, 409);
}

/**
 * Acepta la propuesta: sus posts entran al calendario. En redes que no piden aprobación quedan aprobados, salvo
 * que quien acepta no pueda publicar y ahí la marca publique sola: entonces quedan en borrador (y se dice cuántos).
 */
export async function aceptarSemana(yo: Quien, b: Brand, id?: number): Promise<{ propuesta: Propuesta; calendarizados: number; aprobados: number; enBorrador: number; mensaje: string }> {
  exigirPropuestaAgente(yo, id, "aceptar");
  const pr = await abiertaDe(b, id);
  await sinGenerando(pr, "Todavía se están generando posts. Espera a que terminen.");
  const retener = await redesRetenidas(yo, b.id);
  const r = await aceptarPropuesta(pr, yo, retener);
  await auditar(yo, "semana_aceptada", `${r.calendarizados} posts`);
  const mensaje =
    `${r.calendarizados} post(s) entraron al calendario${r.aprobados ? `, ${r.aprobados} ya aprobado(s)` : ""}.` +
    (r.enBorrador ? ` ${r.enBorrador} quedaron en borrador: la llave no tiene permiso para publicar y en ${[...retener].map((x) => REDES[x]).join(" e ")} la marca publica sola lo aprobado; una persona debe aprobarlos.` : "");
  return { propuesta: pr, ...r, mensaje };
}

/** Descarta la propuesta abierta: borra sus posts y libera sus topics. */
export async function descartarSemana(yo: Quien, b: Brand, id?: number): Promise<{ propuesta: Propuesta; borrados: number }> {
  exigirPropuestaAgente(yo, id, "descartar");
  const pr = await abiertaDe(b, id);
  await sinGenerando(pr, "Todavía se están generando posts. Espera a que terminen para descartarla.");
  const borrados = await descartarPropuesta(pr);
  await auditar(yo, "semana_descartada", String(pr.id));
  return { propuesta: pr, borrados };
}

/** Quita un post de la propuesta abierta (se borra y su topic vuelve a quedar libre). */
export async function quitarDeSemana(yo: Quien, b: Brand, postId: number) {
  const pr = await propuestaAbierta(b.id);
  const p = await getPost(postId);
  if (!pr || !p || p.propuesta_id !== pr.id) throw new ErrorServicio("Ese post ya no está en la propuesta.", 404);
  if (p.estado === "generando") throw new ErrorServicio("Espera a que termine de generarse.", 409);
  await quitarDePropuesta(p);
  await auditar(yo, "semana_post_quitado", `${pr.id}:${postId}`);
}

/** Quién tiene la semana (una persona o nadie). Sus posts pasan a esa persona, o quedan sin asignar con ella. */
export async function asignarSemana(yo: Quien, b: Brand, usuarioId: number | null) {
  const pr = await abiertaDe(b);
  if (usuarioId !== null && !(await esPersona(usuarioId))) throw new ErrorServicio("Solo se asigna a personas.");
  await run("UPDATE propuestas SET asignado_id = ? WHERE id = ?", usuarioId, pr.id);
  await run("UPDATE posts SET asignado_id = ? WHERE propuesta_id = ?", usuarioId, pr.id);
  await auditar(yo, "semana_asignada", `${pr.id}:${usuarioId ?? "nadie"}`);
}
