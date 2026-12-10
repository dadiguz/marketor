"use server";

import fs from "node:fs";
import path from "node:path";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { all, get, run, insert } from "@/lib/db";
import { quien as sesion } from "@/lib/sesion";
import { signIn, signOut } from "@/auth";
import { AuthError } from "next-auth";
import { deleteSecret, getSecret, setSecret } from "@/lib/secrets";
import { validateApiKey } from "@/lib/llm";
import { carpetaMarca } from "@/lib/paths";
import { esFecha, fechaLarga, hoy } from "@/lib/fechas";
import { slugify } from "@/lib/text";
import { BrandDocSchema, borrarMarca, docVacio, getBrand, guardarDoc, leerDoc, REDES, redesDe, TIPOS, type Brand, type Red } from "@/lib/marca";
import { DAILYDEV, leerFuentes, refDeX, urlPublica } from "@/lib/fuentes";
import { analizarPendientes, borrarRef } from "@/lib/referencias";
import { esperarPosts, generarPosts } from "@/lib/generar";
import { MAX_PROPUESTAS, proponerPosts, proponerTopics as proponer } from "@/lib/proponer";
import { lanzar, mensajeOcupado, ocupado } from "@/lib/tareas";
import { borrarAd, CopyAd, corregirVariante, generarAd, getAd, revisarVariante } from "@/lib/ads";
import { aceptarPropuesta, crearPropuesta, descartarPropuesta as descartarPropuestaSemana, huecosSemana, postsDePropuesta, propuestaAbierta, quitarDePropuesta, semanas, type Propuesta } from "@/lib/propuestas";
import { borrarPost, getPost, renderizar, siguienteHueco } from "@/lib/posts";
import { DisenoSchema, disenoDe } from "@/lib/plantillas";
import { asignarCuenta, conexionDe, crearCuentas, guardarAuto, listarCuentas, paginasDe, probarCuenta, puedePublicar, quitarCuenta } from "@/lib/meta";
import { hayAlmacen, probarAlmacen } from "@/lib/almacen";
import { ponerFotos, probarPexels } from "@/lib/stock";
import { aplicarPropuestas, cambiarGol, corregirLamina, descartarPropuesta, revisar } from "@/lib/revision";
import { publicar } from "@/lib/agenda";
import { agentePorNombre, crearLlave, revocarLlave, type Permiso } from "@/lib/llaves";

export type FormState = { ok?: boolean; error?: string; message?: string } | null;

const texto = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const lineas = (fd: FormData, k: string) => texto(fd, k).split(/\r?\n/).map((l) => l.replace(/^\s*[-*]\s*/, "").trim()).filter(Boolean);
const esRed = (r: string): r is Red => r in REDES;
const fallo = (e: unknown): FormState => ({ error: e instanceof Error ? e.message : String(e) });

/** Constancia de algo que terminó en segundo plano (ya sin la sesión a la mano). */
const auditar = (u: { nombre: string; id: number | null }, que: string, detalle = "") =>
  run("INSERT INTO audit_log (quien, que, detalle, usuario_id) VALUES (?, ?, ?, ?)", u.nombre, que, detalle, u.id);

/** Deja constancia de una acción, ligada a la persona. */
async function registrar(que: string, detalle = "") {
  const u = await sesion();
  await run("INSERT INTO audit_log (quien, que, detalle, usuario_id) VALUES (?, ?, ?, ?)", u.nombre, que, detalle, u.id);
}

async function marca(slug: string): Promise<Brand> {
  const b = await getBrand(slug);
  if (!b) throw new Error("Marca no encontrada.");
  return b;
}

/* ---------- Sesión ---------- */

export async function entrarConGoogle(volver: string) {
  await signIn("google", { redirectTo: volver || "/" });
}

export async function entrarConToken(volver: string, fd: FormData) {
  try {
    await signIn("bot", { token: String(fd.get("token") ?? ""), redirectTo: volver || "/" });
  } catch (e) {
    if (e instanceof AuthError) redirect(`/login?error=${e.type}`);
    throw e;
  }
}

export async function entrarDePrueba(volver: string) {
  await signIn("dev", { redirectTo: volver || "/" });
}

export async function salir() {
  await signOut({ redirectTo: "/login" });
}

/* ---------- Ajustes ---------- */

export async function saveApiKey(_: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  const key = texto(fd, "apiKey");
  if (!key) return { error: "Pega tu API key." };
  const v = await validateApiKey(key);
  if (!v.ok) return { error: v.error };
  const where = await setSecret("anthropic_api_key", key);
  await registrar("api_key_guardada", where);
  refresh();
  return { ok: true, message: where === "llavero" ? "Conectada. Guardada en el llavero del sistema." : "Conectada. Guardada en un archivo cifrado (no hay llavero disponible)." };
}

export async function removeApiKey(): Promise<FormState> {
  await sesion();
  await deleteSecret("anthropic_api_key");
  await registrar("api_key_borrada");
  refresh();
  return { ok: true, message: "Llave borrada de este equipo." };
}
/* ---------- Agentes (llaves de API) ---------- */

/** Crea una llave para un agente. La llave completa vuelve una sola vez, en el estado del formulario. */
export async function crearLlaveAgente(_: FormState, fd: FormData): Promise<FormState & { llave?: string } | null> {
  const yo = await sesion();
  if (yo.tipo !== "persona") return { error: "Solo una persona puede crear llaves." };
  const nombre = texto(fd, "agente");
  if (nombre.length < 2 || nombre.length > 40) return { error: "Ponle nombre al agente (de 2 a 40 caracteres)." };
  const permisos: Permiso[] = ["leer"];
  if (fd.get("escribir") === "on") permisos.push("escribir");
  if (fd.get("publicar") === "on") permisos.push("publicar");
  try {
    const agente = await agentePorNombre(nombre);
    const { llave } = await crearLlave(agente, nombre, permisos, yo.id);
    await registrar("llave_creada", `${nombre} · ${llave.slice(0, 8)} · ${permisos.join(",")}`);
    refresh();
    return { ok: true, message: "Llave creada. Cópiala ahora: no se vuelve a mostrar.", llave };
  } catch (e) {
    return fallo(e);
  }
}

export async function revocarLlaveAgente(id: number): Promise<FormState> {
  const yo = await sesion();
  if (yo.tipo !== "persona") return { error: "Solo una persona puede revocar llaves." };
  if (!Number.isInteger(id) || !(await revocarLlave(id))) return { error: "Esa llave ya estaba revocada." };
  await registrar("llave_revocada", String(id));
  refresh();
  return { ok: true, message: "Llave revocada. El agente ya no puede entrar con ella." };
}

/* ---------- Marca ---------- */

export async function crearMarca(_: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  const nombre = texto(fd, "nombre");
  if (!nombre) return { error: "Escribe el nombre de la marca." };
  if (await getBrand(slugify(nombre))) return { error: "Ya existe una marca con ese nombre." };
  const { slug } = await guardarDoc(docVacio(nombre));
  const cuenta = Number(fd.get("cuenta")) || null;
  if (cuenta && (await listarCuentas()).some((c) => c.id === cuenta)) await asignarCuenta((await marca(slug)).id, cuenta);
  await registrar("marca_creada", slug);
  redirect(`/marcas/${slug}/marca`);
}

export async function guardarMarca(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  try {
    const b = await marca(slug);
    const actual = await leerDoc(b);
    const parsed = BrandDocSchema.safeParse({
      ...actual,
      nombre: texto(fd, "nombre"),
      descripcion: texto(fd, "descripcion"),
      voz: texto(fd, "voz"),
      sitio: texto(fd, "sitio"),
      colores: Object.fromEntries(Object.keys((actual).colores).map((k) => [k, texto(fd, `color_${k}`)])),
      fuenteTitulos: texto(fd, "fuenteTitulos"),
      fuenteTexto: texto(fd, "fuenteTexto"),
      fotosBn: fd.get("fotosBn") === "on",
      diagramasVivos: fd.get("diagramasVivos") === "on",
      si: lineas(fd, "si"),
      no: lineas(fd, "no"),
      pilares: lineas(fd, "pilares").map((l) => {
        const i = l.indexOf(":");
        return i < 0 ? { nombre: l, descripcion: "" } : { nombre: l.slice(0, i).trim(), descripcion: l.slice(i + 1).trim() };
      }),
    });
    if (!parsed.success) return { error: parsed.error.issues[0].message };
    await guardarDoc(parsed.data, slug);
    await registrar("marca_guardada", slug);
    refresh();
    return { ok: true, message: "Marca guardada." };
  } catch (e) {
    return fallo(e);
  }
}

export async function guardarRedes(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  try {
    const b = await marca(slug);
    const parsed = BrandDocSchema.safeParse({
      ...(await leerDoc(b)),
      redes: (Object.keys(REDES) as Red[]).map((red) => ({
        red,
        activa: fd.get(`${red}_activa`) === "on",
        idioma: texto(fd, `${red}_idioma`) || "es",
        dias: [1, 2, 3, 4, 5, 6, 7].filter((d) => fd.get(`${red}_dia_${d}`) === "on"),
        hora: texto(fd, `${red}_hora`) || "10:00",
        aprobacion: texto(fd, `${red}_aprobacion`) !== "automatica",
      })),
    });
    if (!parsed.success) return { error: parsed.error.issues[0].message };
    await guardarDoc(parsed.data, slug);
    await registrar("redes_guardadas", slug);
    refresh();
    return { ok: true, message: "Redes guardadas." };
  } catch (e) {
    return fallo(e);
  }
}

export async function borrarArchivo(slug: string, carpeta: "logos" | "fotos" | "fuentes", nombre: string): Promise<FormState> {
  await sesion();
  await marca(slug);
  if (nombre.includes("/") || nombre.includes("\\") || nombre.startsWith(".")) return { error: "Nombre no válido." };
  fs.rmSync(path.join(carpetaMarca(slug, carpeta), nombre), { force: true });
  refresh();
  return { ok: true, message: `Se quitó ${nombre}.` };
}

export async function eliminarMarca(slug: string): Promise<FormState> {
  await sesion();
  // Las cuentas de redes no son de la marca: siguen conectadas para las demás.
  await borrarMarca(slug);
  await registrar("marca_eliminada", slug);
  redirect("/");
}

/* ---------- Topics y fuentes ---------- */

export async function crearTopic(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  try {
    const b = await marca(slug);
    const titulo = texto(fd, "titulo");
    const url = texto(fd, "url");
    const tipo = texto(fd, "tipo");
    if (!titulo) return { error: "Escribe el tema." };
    if (url && !urlPublica(url)) return { error: "El enlace debe ser una dirección pública que empiece con http." };
    if (!(tipo in TIPOS)) return { error: "Elige un tipo de post." };
    const pilar = Number(fd.get("pilar")) || null;
    await run("INSERT INTO topics (brand_id, titulo, notas, tipo, pillar_id, url, creado_por, creado_por_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", b.id, titulo.slice(0, 200), texto(fd, "notas"), tipo, pilar, url, (await sesion()).nombre, (await sesion()).id);
    refresh();
    return { ok: true, message: `Topic agregado: “${titulo.slice(0, 60)}”.` };
  } catch (e) {
    return fallo(e);
  }
}

export async function estadoTopic(slug: string, id: number, estado: "nuevo" | "descartado"): Promise<FormState> {
  await sesion();
  await run("UPDATE topics SET estado = ? WHERE id = ? AND brand_id = ?", estado, id, (await marca(slug)).id);
  refresh();
  return { ok: true, message: estado === "descartado" ? "Topic descartado." : "Topic restaurado." };
}

export async function agregarFuente(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  try {
    const b = await marca(slug);
    const tipo = texto(fd, "tipo");
    const valor = texto(fd, "valor");
    let url: string;
    let nombre = texto(fd, "nombre");
    if (tipo === "rss") {
      if (!urlPublica(valor)) return { error: "Pega la dirección del RSS (debe empezar con http)." };
      url = valor;
      nombre ||= new URL(valor).hostname.replace(/^www\./, "");
    } else if (tipo === "dailydev") {
      const que = texto(fd, "dailydev");
      if (!(await getSecret("dailydev_token"))) return { error: "Primero agrega tu token de daily.dev en Ajustes." };
      if (que === "tag") {
        const tag = valor.replace(/^#/, "").toLowerCase();
        if (!/^[a-z0-9.+#-]{1,40}$/.test(tag)) return { error: "Escribe el tag de daily.dev, por ejemplo “ai” o “react”." };
        url = `tag/${tag}`;
        nombre ||= `daily.dev: #${tag}`;
      } else if (que in DAILYDEV) {
        url = que;
        nombre ||= `daily.dev: ${DAILYDEV[que as keyof typeof DAILYDEV]}`;
      } else return { error: "Elige qué leer de daily.dev." };
    } else if (tipo === "x") {
      if (!(await getSecret("x_bearer"))) return { error: "Primero agrega el Bearer Token de X en Ajustes." };
      const ref = refDeX(valor);
      if (!ref) return { error: "Pega el enlace de una lista de X o escribe una cuenta, por ejemplo @usuario." };
      url = ref;
      nombre ||= ref.startsWith("lista/") ? `X: lista ${ref.slice(6)}` : `X: @${ref.slice(7)}`;
    } else return { error: "Elige el tipo de fuente." };
    if (await get("SELECT 1 FROM sources WHERE brand_id = ? AND url = ?", b.id, url)) return { error: "Esa fuente ya está agregada." };
    const id = await insert("INSERT INTO sources (brand_id, nombre, tipo, url) VALUES (?, ?, ?, ?)", b.id, nombre, tipo, url);
    // X cobra por lectura: no se lee al agregar, solo cuando alguien lo pide.
    if (tipo === "x") {
      refresh();
      return { ok: true, message: "Fuente de X agregada. Se lee cuando pulses “Leer”; cada lectura tiene costo." };
    }
    const r = await leerFuentes(b.id, id, await sesion());
    refresh();
    return r.errores.length ? { error: `Fuente agregada, pero no se pudo leer. ${r.errores[0]}` } : { ok: true, message: `Fuente agregada: ${r.nuevos} topics nuevos.` };
  } catch (e) {
    return fallo(e);
  }
}

export async function quitarFuente(slug: string, id: number): Promise<FormState> {
  await sesion();
  await run("DELETE FROM sources WHERE id = ? AND brand_id = ?", id, (await marca(slug)).id);
  refresh();
  return { ok: true, message: "Fuente quitada. Sus topics se conservan." };
}

export async function leerFuentesAhora(slug: string, soloId?: number): Promise<FormState> {
  await sesion();
  const r = await leerFuentes((await marca(slug)).id, soloId, await sesion());
  refresh();
  if (r.errores.length) return { error: `${r.nuevos} topics nuevos. No se pudo leer: ${r.errores.join(" · ")}` };
  return { ok: true, message: r.nuevos ? `${r.nuevos} topics nuevos.` : "Sin novedades en las fuentes." };
}

/** Lee todas las fuentes que no cobran por lectura (RSS y daily.dev). Las de X se leen una por una, con confirmación. */
export async function leerGratis(slug: string): Promise<FormState> {
  await sesion();
  const b = await marca(slug);
  const ids = await all<{ id: number }>("SELECT id FROM sources WHERE brand_id = ? AND activa = 1 AND tipo <> 'x'", b.id);
  let nuevos = 0;
  const errores: string[] = [];
  for (const { id } of ids) {
    const r = await leerFuentes(b.id, id, await sesion());
    nuevos += r.nuevos;
    errores.push(...r.errores);
  }
  refresh();
  if (errores.length) return { error: `${nuevos} topics nuevos. No se pudo leer: ${errores.join(" · ")}` };
  return { ok: true, message: nuevos ? `${nuevos} topics nuevos.` : "Sin novedades en las fuentes." };
}

/* ---------- Generar ---------- */

const SIN_LLAVE = "Falta conectar Claude. Pega tu API key en Ajustes y vuelve a intentarlo.";

export async function generar(slug: string, topicId: number, _: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  try {
    const b = await marca(slug);
    const redes = (Object.keys(REDES) as Red[]).filter((r) => fd.get(`red_${r}`) === "on");
    if (!redes.length) return { error: "Marca al menos una red." };
    if (!(await getSecret("anthropic_api_key"))) return { error: SIN_LLAVE };
    const ids = await generarPosts(b, topicId, redes, await sesion(), undefined, fd.get("gol") === "on");
    await registrar("posts_generados", `topic ${topicId}: ${redes.join(", ")}`);
    await lanzar({ brandId: b.id, usuarioId: (await sesion()).id, titulo: `Generar ${(ids).length} post(s)` }, async () => {
      const r = await esperarPosts(ids);
      if (!r.listos) throw new Error("Los posts no se pudieron generar. Ábrelos en Posts para ver el motivo.");
      return { mensaje: `${r.listos} post(s) listos para revisar.${r.fallidos ? ` ${r.fallidos} no se pudieron generar.` : ""}`, enlace: (ids).length === 1 ? `/marcas/${b.slug}/posts/${ids[0]}` : `/marcas/${b.slug}/posts` };
    });
    refresh();
    return { ok: true, message: `Generando ${(ids).length} post(s). Puedes seguir en otra pantalla; el aviso de abajo te dice cuando termine.` };
  } catch (e) {
    return fallo(e);
  }
}

/**
 * Propone una semana: un post por cada día de esa semana que toca publicar y está vacío. Usa los topics
 * sin usar y propone los que falten. Los posts quedan en una propuesta, fuera del calendario, hasta
 * que alguien la acepta. Corre en segundo plano.
 */
export async function proponerSemana(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  try {
    const b = await marca(slug);
    const lunes = texto(fd, "semana");
    if (!semanas(12).includes(lunes)) return { error: "Elige la semana que quieres proponer." };
    if (await propuestaAbierta(b.id)) return { error: "Ya hay una propuesta de semana abierta. Acéptala o descártala antes de pedir otra." };
    const faltan = await huecosSemana(b.id,lunes);
    if (!faltan.length) return { error: "Esa semana ya tiene todos sus posts, o no le quedan días por delante." };
    if (!(await getSecret("anthropic_api_key"))) return { error: SIN_LLAVE };
    const quien = await sesion();
    const gol = fd.get("gol") === "on";
    const id = await crearPropuesta(b.id, lunes, quien);
    try {
      await lanzar({ brandId: b.id, usuarioId: (await sesion()).id, titulo: `Proponer semana del ${fechaLarga(lunes).toLowerCase()}: ${faltan.length} post(s)`, clave: `proponer:${b.id}` }, async () => {
        try {
          const r = await proponerPosts(b, faltan.map((h) => ({ redes: [h.red], fecha: h.fecha, hora: h.hora })), quien, id, gol);
          await auditar(quien, "semana_propuesta", `${r.posts} posts`);
          if (!r.posts && !r.fallidos) throw new Error("No se encontraron temas para proponer. Intenta de nuevo más tarde.");
          return { mensaje: `La propuesta está lista: ${r.posts} post(s) para revisar.${frase(r)} Nada entra al calendario hasta que la aceptes.`, enlace: `/marcas/${b.slug}/calendario/propuesta` };
        } catch (e) {
          // Sin posts no queda nada que revisar: la propuesta se cierra para poder pedir otra.
          if (!(await postsDePropuesta(id)).length) await descartarPropuestaSemana({ id } as Propuesta);
          throw e;
        }
      });
    } catch (e) {
      await descartarPropuestaSemana({ id } as Propuesta);
      throw e;
    }
  } catch (e) {
    return fallo(e);
  }
  // La propuesta se va llenando en su pestaña mientras Claude trabaja.
  redirect(`/marcas/${slug}/calendario/propuesta`);
}

const deLaMarca = async (slug: string) => {
  const b = await marca(slug);
  return { b, pr: await propuestaAbierta((b).id) };
};

/** Acepta la propuesta abierta: sus posts entran al calendario. */
export async function aceptarSemana(slug: string): Promise<FormState> {
  await sesion();
  const { b, pr } = await deLaMarca(slug);
  if (!pr) return { error: "No hay una propuesta abierta." };
  if ((await postsDePropuesta(pr.id)).some((p) => p.estado === "generando")) return { error: "Todavía se están generando posts. Espera a que terminen." };
  const r = await aceptarPropuesta(pr, await sesion());
  await registrar("semana_aceptada", `${r.calendarizados} posts`);
  redirect(`/marcas/${b.slug}/calendario?mes=${pr.semana.slice(0, 7)}`);
}

/** Descarta la propuesta abierta: borra sus posts y libera sus topics. */
export async function descartarSemana(slug: string): Promise<FormState> {
  await sesion();
  const { b, pr } = await deLaMarca(slug);
  if (!pr) return { error: "No hay una propuesta abierta." };
  if ((await postsDePropuesta(pr.id)).some((p) => p.estado === "generando")) return { error: "Todavía se están generando posts. Espera a que terminen para descartarla." };
  await descartarPropuestaSemana(pr);
  await registrar("semana_descartada", String(pr.id));
  redirect(`/marcas/${b.slug}/calendario`);
}

/** Quita un post de la propuesta abierta. */
export async function quitarDeSemana(slug: string, postId: number): Promise<FormState> {
  await sesion();
  const { pr } = await deLaMarca(slug);
  const p = await getPost(postId);
  if (!pr || !p || p.propuesta_id !== pr.id) return { error: "Ese post ya no está en la propuesta." };
  if (p.estado === "generando") return { error: "Espera a que termine de generarse." };
  await quitarDePropuesta(p);
  refresh();
  return { ok: true, message: "Post quitado de la propuesta." };
}

const frase = (r: { fallidos: number; topicsNuevos: number; sinTopic: number }) =>
  `${r.fallidos ? ` ${r.fallidos} no se pudieron generar.` : ""}${r.topicsNuevos ? ` Claude propuso ${r.topicsNuevos} topic(s) nuevo(s) para completar.` : ""}${r.sinTopic ? ` Faltaron temas para ${r.sinTopic}.` : ""}`;

/** Propone posts: tantos temas como se pidan, cada uno en las redes marcadas. Corre en segundo plano. */
export async function proponerPostsDe(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  try {
    const b = await marca(slug);
    const cuantos = Number(texto(fd, "cuantos"));
    if (!Number.isInteger(cuantos) || cuantos < 1 || cuantos > MAX_PROPUESTAS) return { error: `Escribe cuántos temas, de 1 a ${MAX_PROPUESTAS}.` };
    const redes = (Object.keys(REDES) as Red[]).filter((r) => fd.get(`red_${r}`) === "on");
    if (!redes.length) return { error: "Marca al menos una red." };
    if (!(await getSecret("anthropic_api_key"))) return { error: SIN_LLAVE };
    const quien = await sesion();
    const gol = fd.get("gol") === "on";
    await lanzar({ brandId: b.id, usuarioId: (await sesion()).id, titulo: `Proponer posts: ${cuantos} tema(s) en ${redes.length} red(es)`, clave: `proponer:${b.id}` }, async () => {
      const r = await proponerPosts(b, Array.from({ length: cuantos }, () => ({ redes })), quien, undefined, gol);
      await auditar(quien, "posts_propuestos", `${r.posts} posts`);
      if (!r.posts) throw new Error(r.fallidos ? "Los posts no se pudieron generar. Ábrelos en Posts para ver el motivo." : "No se encontraron temas para proponer. Intenta de nuevo más tarde.");
      return { mensaje: `${r.posts} post(s) listos para revisar.${frase(r)}`, enlace: `/marcas/${b.slug}/posts` };
    });
    return { ok: true, message: "Proponiendo posts. Puedes seguir en otra pantalla; el aviso de abajo te dice cuando termine." };
  } catch (e) {
    return fallo(e);
  }
}

/* ---------- Posts ---------- */

export async function crearPostManual(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  const b = await marca(slug);
  const red = texto(fd, "red");
  if (!esRed(red)) return { error: "Elige una red." };
  const cfg = (await redesDe(b.id)).find((r) => r.red === red);
  const hueco = await siguienteHueco(b.id, red);
  const id = await insert(
      "INSERT INTO posts (brand_id, red, idioma, tipo, titulo, diseno_json, fecha, hora, creado_por, creado_por_id) VALUES (?, ?, ?, 'empresa', 'Post nuevo', ?, ?, ?, ?, ?)",
      b.id, red, cfg?.idioma ?? "es", JSON.stringify(DisenoSchema.parse({ laminas: [{ tipo: "portada", titulo: "Escribe aquí el *titular*" }] })), hueco?.fecha ?? null, hueco?.hora ?? null, (await sesion()).nombre, (await sesion()).id);
  try {
    await renderizar(id, b);
  } catch {
    /* sin Chrome: el post queda sin imagen y el editor lo avisa */
  }
  redirect(`/marcas/${slug}/posts/${id}`);
}

export async function guardarPost(slug: string, id: number, _: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  try {
    const b = await marca(slug);
    const p = await getPost(id);
    if (!p || p.brand_id !== b.id) return { error: "Post no encontrado." };
    if (p.estado === "generando") return { error: "Espera a que termine de generarse." };
    const enCurso = await ocupado(`post:${id}`);
    if (enCurso) return { error: mensajeOcupado(enCurso) };
    const fecha = texto(fd, "fecha");
    const hora = texto(fd, "hora");
    if (fecha && !esFecha(fecha)) return { error: "La fecha no es válida." };
    if (hora && !/^\d{2}:\d{2}$/.test(hora)) return { error: "La hora no es válida." };
    const tipo = texto(fd, "tipo");
    if (!(tipo in TIPOS)) return { error: "Elige un tipo de post." };
    let crudo: unknown;
    try {
      crudo = JSON.parse(texto(fd, "diseno"));
    } catch {
      return { error: "No se pudo leer el diseño de la imagen." };
    }
    const parsed = DisenoSchema.safeParse(crudo);
    if (!parsed.success) return { error: `Imagen: ${parsed.error.issues[0].message} (${parsed.error.issues[0].path.join(" › ")})` };
    if (parsed.data.laminas.some((l) => l.foto === "buscar" && !l.busqueda)) return { error: "Para buscar una foto en el banco, escribe qué buscar (en inglés)." };
    const { diseno: listo, sinFoto } = await ponerFotos(parsed.data, id);
    const diseno = { data: listo };
    const cambioImagen = JSON.stringify(diseno.data) !== JSON.stringify(disenoDe(p.diseno_json)) || p.imagenes === 0;
    await run(
      "UPDATE posts SET titulo = ?, copy = ?, tipo = ?, pillar_id = ?, fecha = ?, hora = ?, diseno_json = ?, actualizado_en = datetime('now') WHERE id = ?",
      texto(fd, "titulo").slice(0, 80) || "Sin título", texto(fd, "copy"), tipo, Number(fd.get("pilar")) || null, fecha || null, fecha ? hora || "10:00" : null, JSON.stringify(diseno.data), id,
    );
    if (cambioImagen) await renderizar(id, b, diseno.data);
    // La revisión anterior y sus propuestas ya no corresponden a este post.
    if (cambioImagen || texto(fd, "copy") !== p.copy) await run("UPDATE posts SET revision_json = NULL WHERE id = ?", id);
    await registrar("post_editado", String(id));
    refresh();
    if (sinFoto) return { ok: true, message: `Guardado. No se encontró foto para ${sinFoto} lámina(s); prueba con otra búsqueda.` };
    return { ok: true, message: cambioImagen ? "Guardado. La imagen se volvió a generar." : "Guardado." };
  } catch (e) {
    return fallo(e);
  }
}

export async function cambiarEstado(slug: string, id: number, a: "aprobado" | "borrador" | "publicado"): Promise<FormState> {
  await sesion();
  const b = await marca(slug);
  const p = await getPost(id);
  if (!p || p.brand_id !== b.id) return { error: "Post no encontrado." };
  if (p.estado === "generando") return { error: "Espera a que termine de generarse." };
  const enCurso = await ocupado(`post:${id}`);
  if (enCurso) return { error: mensajeOcupado(enCurso) };
  if (a === "aprobado") {
    if (!p.copy.trim()) return { error: "No se puede aprobar: el post no tiene texto." };
    if (!p.imagenes) return { error: "No se puede aprobar: el post no tiene imagen. Guárdalo para generarla." };
    const yo = await sesion();
    await run("UPDATE posts SET estado = 'aprobado', aprobado_por = ?, aprobado_por_id = ?, aprobado_en = datetime('now','localtime'), error = NULL, intento_en = NULL, actualizado_en = datetime('now') WHERE id = ?", yo.nombre, yo.id, id);
  } else if (a === "publicado") {
    const yo = await sesion();
    await run("UPDATE posts SET estado = 'publicado', publicado_en = datetime('now','localtime'), publicado_por = ?, publicado_por_id = ?, fecha = COALESCE(fecha, ?), error = NULL, intento_en = NULL, actualizado_en = datetime('now') WHERE id = ?", `${yo.nombre} (a mano)`, yo.id, hoy(), id);
  } else {
    await run("UPDATE posts SET estado = 'borrador', aprobado_por = NULL, aprobado_por_id = NULL, aprobado_en = NULL, publicado_por_id = NULL, publicado_en = NULL, publicado_por = NULL, enlace = NULL, error = NULL, intento_en = NULL, actualizado_en = datetime('now') WHERE id = ?", id);
  }
  await registrar(`post_${a}`, String(id));
  refresh();
  const fresco = (await getPost(id))!;
  return {
    ok: true,
    message:
      a === "aprobado" ? (fresco.fecha ? `Aprobado y agendado: ${fechaLarga(fresco.fecha)} a las ${fresco.hora}.` : "Aprobado. Ponle fecha para agendarlo.") : a === "publicado" ? "Marcado como publicado." : "Regresó a borrador.",
  };
}

/** Vuelve a pedirle el post a Claude con el mismo topic, red y fecha. */
export async function regenerar(slug: string, id: number): Promise<FormState> {
  await sesion();
  try {
    const b = await marca(slug);
    const p = await getPost(id);
    if (!p || p.brand_id !== b.id) return { error: "Post no encontrado." };
    if (!p.topic_id) return { error: "Este post no viene de un topic; edítalo a mano." };
    if (!(await getSecret("anthropic_api_key"))) return { error: SIN_LLAVE };
    const [nuevo] = await generarPosts(b, p.topic_id, [p.red], await sesion(), undefined, !!p.gol);
    await run("UPDATE posts SET fecha = ?, hora = ? WHERE id = ?", p.fecha, p.hora, nuevo);
    await borrarPost(id);
    redirect(`/marcas/${slug}/posts/${nuevo}`);
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e; // redirect
    return fallo(e);
  }
}

export async function eliminarPost(slug: string, id: number): Promise<FormState> {
  await sesion();
  const p = await getPost(id);
  if (p && p.brand_id === (await marca(slug)).id) {
    const enCurso = await ocupado(`post:${id}`);
    if (enCurso) return { error: mensajeOcupado(enCurso) };
    await borrarPost(id);
    await registrar("post_eliminado", String(id));
  }
  redirect(`/marcas/${slug}/posts`);
}

/** Elimina varios posts de una vez (selección en la lista de Posts). */
export async function eliminarPosts(slug: string, ids: number[]): Promise<FormState> {
  await sesion();
  try {
    const b = await marca(slug);
    let n = 0;
    let ocupados = 0;
    for (const id of ids.filter((x) => Number.isInteger(x)).slice(0, 500)) {
      const p = await getPost(id);
      if (!p || p.brand_id !== b.id) continue;
      if (await ocupado(`post:${id}`)) {
        ocupados++;
        continue;
      }
      await borrarPost(id);
      n++;
    }
    if (n) await registrar("posts_eliminados", String(n));
    refresh();
    const aparte = ocupados ? ` ${ocupados} no se eliminaron porque Claude los está trabajando.` : "";
    return n ? { ok: true, message: `${n} post(s) eliminados.${aparte}` } : { error: ocupados ? `No se eliminó nada: Claude está trabajando ${ocupados === 1 ? "ese post" : "esos posts"}. Espera a que termine.` : "No se eliminó nada: esos posts ya no existen." };
  } catch (e) {
    return fallo(e);
  }
}

/* ---------- Referencias ---------- */

export async function leerReferencias(slug: string): Promise<FormState> {
  await sesion();
  const b = await marca(slug);
  const n = await analizarPendientes(b.id, slug);
  refresh();
  return n ? { ok: true, message: `Leyendo ${n} referencia(s) con Claude.` } : { ok: true, message: "Todas las referencias ya están leídas." };
}

export async function quitarReferencia(slug: string, id: number): Promise<FormState> {
  await sesion();
  await borrarRef((await marca(slug)).id, slug, id);
  refresh();
  return { ok: true, message: "Referencia quitada." };
}

/* ---------- Publicación ---------- */

export async function publicarAhora(slug: string, id: number): Promise<FormState> {
  await sesion();
  const b = await marca(slug);
  const p = await getPost(id);
  if (!p || p.brand_id !== b.id) return { error: "Post no encontrado." };
  const r = await publicar(id, await sesion());
  refresh();
  return r.ok ? { ok: true, message: "Publicado." } : { error: r.error };
}

/** Paso 1: valida las credenciales y, si solo hay una página, la conecta; si hay varias, pide elegir con "pagina". */
/** Conecta todas las páginas que administra el token (cada una queda como cuenta). Con slug, la asigna a esa marca. */
export async function conectarCuenta(slug: string | null, _: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  try {
    const appId = texto(fd, "appId");
    const appSecret = texto(fd, "appSecret");
    const token = texto(fd, "token");
    if (!/^\d{5,}$/.test(appId)) return { error: "El App ID son solo números." };
    if (!appSecret || !token) return { error: "Pega el App Secret y el token de usuario." };
    const { userToken, paginas } = await paginasDe(appId, appSecret, token);
    if (!paginas.length) return { error: "Ese token no administra ninguna página. Al generarlo, marca los permisos de páginas y elige tu página." };
    const ids = await crearCuentas({ appId, appSecret, userToken }, paginas, (await sesion()).id);
    if (slug && ids.length === 1) await asignarCuenta((await marca(slug)).id, ids[0]);
    await registrar("cuenta_conectada", paginas.map((p) => p.nombre).join(", "));
    refresh();
    const nombres = paginas.map((p) => `“${p.nombre}”${p.igUsuario ? ` (@${p.igUsuario})` : ""}`).join(", ");
    return { ok: true, message: `${paginas.length === 1 ? "Conectada la página" : `Conectadas ${paginas.length} páginas:`} ${nombres}.${slug && ids.length > 1 ? " Elige cuál usa esta marca." : ""}` };
  } catch (e) {
    return fallo(e);
  }
}

/** La marca usa esta cuenta (o ninguna). */
export async function elegirCuenta(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  const b = await marca(slug);
  const id = Number(fd.get("cuenta")) || null;
  if (id && !(await listarCuentas()).some((c) => c.id === id)) return { error: "Esa cuenta ya no existe." };
  await asignarCuenta(b.id, id);
  await registrar("cuenta_asignada", `${slug}: ${id ?? "ninguna"}`);
  refresh();
  return { ok: true, message: id ? "Cuenta asignada a la marca." : "La marca ya no usa ninguna cuenta." };
}

export async function quitarCuentaDe(id: number): Promise<FormState> {
  await sesion();
  if (!(await quitarCuenta(id))) return { error: "Alguna marca usa esta cuenta. Cámbiala en esas marcas antes de quitarla." };
  await registrar("cuenta_quitada", String(id));
  refresh();
  return { ok: true, message: "Cuenta quitada y sus tokens borrados." };
}

export async function probarCuentaDe(id: number): Promise<FormState> {
  await sesion();
  const error = await probarCuenta(id);
  refresh();
  return error ? { error: `La cuenta no responde: ${error}` } : { ok: true, message: "La cuenta funciona." };
}

export async function guardarPublicacion(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  const b = await marca(slug);
  const c = await conexionDe(b.id);
  if (!c) return { error: "Primero conecta la cuenta." };
  const auto = { facebook: fd.get("auto_facebook") === "on", instagram: fd.get("auto_instagram") === "on" && puedePublicar(c, "instagram") };
  if (auto.instagram && !(await hayAlmacen())) return { error: "Para publicar solo en Instagram la app debe estar en un dominio público con https, o tener el token de Vercel Blob en Ajustes." };
  await guardarAuto(b.id, auto);
  await registrar("publicacion_automatica", `${slug}: facebook ${auto.facebook ? "sí" : "no"}, instagram ${auto.instagram ? "sí" : "no"}`);
  refresh();
  const on = [auto.facebook && "Facebook", auto.instagram && "Instagram"].filter(Boolean);
  return { ok: true, message: on.length ? `Publicación automática encendida en ${on.join(" e ")}.` : "Publicación automática apagada: todo se publica a mano." };
}

export async function saveBlobToken(_: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  const t = texto(fd, "blobToken");
  if (!t) return { error: "Pega el token de Vercel Blob." };
  const v = await probarAlmacen(t);
  if (!v.ok) return { error: v.error };
  await setSecret("vercel_blob", t);
  await registrar("blob_guardado");
  refresh();
  return { ok: true, message: "Almacenamiento conectado y probado." };
}

export async function removeBlobToken(): Promise<FormState> {
  await sesion();
  await deleteSecret("vercel_blob");
  refresh();
  return { ok: true, message: "Token borrado de este equipo." };
}

/* ---------- Tokens de fuentes ---------- */

export async function saveSourceToken(cual: "dailydev_token" | "x_bearer", _: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  const t = texto(fd, "token");
  if (!t) return { error: "Pega el token." };
  if (cual === "dailydev_token") {
    // Una solicitud de prueba (cuenta contra la cuota de daily.dev).
    const res = await fetch("https://api.daily.dev/public/v1/profile/", { headers: { Authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (!res) return { error: "No hubo conexión con daily.dev." };
    if (res.status === 401 || res.status === 403) return { error: "daily.dev no aceptó ese token." };
    if (!res.ok && res.status !== 429) return { error: `daily.dev respondió ${res.status}.` };
  }
  await setSecret(cual, t);
  await registrar("token_de_fuente_guardado", cual);
  refresh();
  return { ok: true, message: cual === "dailydev_token" ? "Token de daily.dev guardado y probado." : "Bearer Token de X guardado. No se probó, porque en X cada lectura cuesta." };
}

export async function removeSourceToken(cual: "dailydev_token" | "x_bearer"): Promise<FormState> {
  await sesion();
  await deleteSecret(cual);
  refresh();
  return { ok: true, message: "Token borrado de este equipo." };
}

export async function savePexelsKey(_: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  const k = texto(fd, "token");
  if (!k) return { error: "Pega la llave de Pexels." };
  const v = await probarPexels(k);
  if (!v.ok) return { error: v.error };
  await setSecret("pexels_key", k);
  await registrar("pexels_guardado");
  refresh();
  return { ok: true, message: "Banco de fotos conectado y probado." };
}

export async function removePexelsKey(): Promise<FormState> {
  await sesion();
  await deleteSecret("pexels_key");
  refresh();
  return { ok: true, message: "Llave borrada de este equipo." };
}

/* ---------- Revisión de calidad ---------- */

export async function revisarCalidad(slug: string, id: number, corregir: boolean): Promise<FormState> {
  await sesion();
  try {
    const b = await marca(slug);
    const p = await getPost(id);
    if (!p || p.brand_id !== b.id) return { error: "Post no encontrado." };
    if (p.estado === "generando") return { error: "Espera a que termine de generarse." };
    if (!(await getSecret("anthropic_api_key"))) return { error: SIN_LLAVE };
    // Un post aprobado o publicado solo se revisa; no se le cambia nada.
    const arreglar = corregir && (p.estado === "borrador" || p.estado === "fallido");
    await lanzar({ brandId: b.id, usuarioId: (await sesion()).id, titulo: `Revisar calidad: ${p.titulo || "post"}`, clave: `post:${id}` }, async () => {
      const r = await revisar(b, id, arreglar);
      if (r.error) throw new Error(r.error);
      return {
        mensaje: `Calificación ${r.calificacion}/10.${r.corregidas ? ` Se aplicaron ${r.corregidas} corrección(es).` : ""}${r.propuestas?.length ? ` ${r.propuestas.length} propuesta(s) de cambio.` : " Sin propuestas."}`,
        enlace: `/marcas/${b.slug}/posts/${id}`,
      };
    });
    return { ok: true, message: "Revisando. Puedes seguir en otra pantalla; el aviso de abajo te dice cuando termine." };
  } catch (e) {
    return fallo(e);
  }
}

const EDITABLE = "Solo se pueden aplicar cambios a un borrador. Regresa el post a borrador primero.";

/** Aplica una propuesta de la revisión (o todas las pendientes con "todas"). */
export async function aplicarPropuesta(slug: string, id: number, cual: string): Promise<FormState> {
  await sesion();
  try {
    const b = await marca(slug);
    const p = await getPost(id);
    if (!p || p.brand_id !== b.id) return { error: "Post no encontrado." };
    if (p.estado !== "borrador" && p.estado !== "fallido") return { error: EDITABLE };
    const enCurso = await ocupado(`post:${id}`);
    if (enCurso) return { error: mensajeOcupado(enCurso) };
    const r = await aplicarPropuestas(b, id, cual === "todas" ? "todas" : [cual]);
    refresh();
    if (!r.aplicadas) return { error: "Esa propuesta ya no se puede aplicar. Revisa de nuevo para obtener propuestas al día." };
    await registrar("propuesta_aplicada", `${id}:${cual}`);
    // Segunda revisión con el post ya cambiado: la calificación y las propuestas quedan al día solas.
    const quien = await sesion();
    await lanzar({ brandId: b.id, usuarioId: quien.id, titulo: `Segunda revisión: ${p.titulo || "post"}`, clave: `post:${id}` }, async () => {
      const rev = await revisar(b, id, false);
      if (rev.error) throw new Error(rev.error);
      return { mensaje: nuevaNota(rev).trim(), enlace: `/marcas/${b.slug}/posts/${id}` };
    }).catch(() => {});
    return { ok: true, message: `${r.aplicadas === 1 ? "Propuesta aplicada" : `${r.aplicadas} propuestas aplicadas`}.${r.sinFoto ? ` No se encontró foto para ${r.sinFoto} lámina(s).` : ""} Claude vuelve a revisar el post.` };
  } catch (e) {
    return fallo(e);
  }
}

export async function descartarPropuestaDe(slug: string, id: number, cual: string): Promise<FormState> {
  await sesion();
  const b = await marca(slug);
  const p = await getPost(id);
  if (!p || p.brand_id !== b.id) return { error: "Post no encontrado." };
  if (!await descartarPropuesta(id, cual)) return { error: "Esa propuesta ya no está pendiente." };
  refresh();
  return { ok: true, message: "Propuesta descartada." };
}

/** Rehace una lámina con el comentario de quien la revisa. Las demás no cambian. */
export async function corregirLaminaDe(slug: string, id: number, n: number, _: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  try {
    const b = await marca(slug);
    const p = await getPost(id);
    if (!p || p.brand_id !== b.id) return { error: "Post no encontrado." };
    if (p.estado !== "borrador" && p.estado !== "fallido") return { error: EDITABLE };
    const comentario = texto(fd, "comentario").slice(0, 1000);
    if (comentario.length < 3) return { error: "Escribe qué quieres que cambie en esta lámina." };
    if (!(await getSecret("anthropic_api_key"))) return { error: SIN_LLAVE };
    const quien = await sesion();
    await lanzar({ brandId: b.id, usuarioId: (await sesion()).id, titulo: `Corregir lámina ${n}: ${p.titulo || "post"}`, clave: `post:${id}` }, async () => {
      const r = await corregirLamina(b, id, n, comentario);
      await auditar(quien, "lamina_corregida", `${id}:${n}`);
      // Segunda revisión: la calificación se pone al día con la lámina nueva (solo propone, no cambia nada).
      const rev = await revisar(b, id, false);
      return { mensaje: `${r.queCambio}${r.sinFoto ? " No se encontró foto; prueba pidiendo otra." : ""}${nuevaNota(rev)}`, enlace: `/marcas/${b.slug}/posts/${id}` };
    });
    return { ok: true, message: `Corrigiendo la lámina ${n}. Puedes seguir en otra pantalla; el aviso de abajo te dice cuando termine.` };
  } catch (e) {
    return fallo(e);
  }
}

/** Claude busca en la web, cruza con las fuentes guardadas y deja tres topics propuestos. */
export async function proponerTopics(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  try {
    const b = await marca(slug);
    if (!(await getSecret("anthropic_api_key"))) return { error: SIN_LLAVE };
    const cuantos = Number(texto(fd, "cuantos"));
    if (!Number.isInteger(cuantos) || cuantos < 1 || cuantos > MAX_PROPUESTAS) return { error: `Escribe cuántos topics proponer, de 1 a ${MAX_PROPUESTAS}.` };
    const quien = await sesion();
    await lanzar({ brandId: b.id, usuarioId: (await sesion()).id, titulo: `Proponer ${cuantos} topic(s)`, clave: `proponer:${b.id}` }, async () => {
      const r = await proponer(b, cuantos, quien);
      await auditar(quien, "topics_propuestos", `${b.slug}:${r.topics}`);
      if (!r.topics) throw new Error("Claude buscó pero no encontró temas nuevos con una fuente clara. Intenta de nuevo más tarde.");
      return {
        mensaje: `${r.topics} topic(s) propuestos con ${r.busquedas} búsqueda(s) en la web.${r.cruzados ? ` ${r.cruzados} también aparece(n) en tus fuentes.` : ""}${r.fuentesNuevas.length ? ` Fuentes nuevas: ${r.fuentesNuevas.join(", ")}.` : ""}`,
        enlace: `/marcas/${b.slug}/topics`,
      };
    });
    return { ok: true, message: "Buscando temas. Puedes seguir en otra pantalla; el aviso de abajo te dice cuando termine." };
  } catch (e) {
    return fallo(e);
  }
}

/** Pone o quita el "gol" de un post: Claude reescribe el texto para mencionar (o dejar de mencionar) a la marca. */
export async function meterGol(slug: string, id: number, gol: boolean): Promise<FormState> {
  await sesion();
  try {
    const b = await marca(slug);
    const p = await getPost(id);
    if (!p || p.brand_id !== b.id) return { error: "Post no encontrado." };
    if (p.estado !== "borrador" && p.estado !== "fallido") return { error: EDITABLE };
    if (!p.copy.trim()) return { error: "El post todavía no tiene texto." };
    if (!(await getSecret("anthropic_api_key"))) return { error: SIN_LLAVE };
    const quien = await sesion();
    await lanzar({ brandId: b.id, usuarioId: (await sesion()).id, titulo: `${gol ? "Meter gol" : "Quitar el gol"}: ${p.titulo || "post"}`, clave: `post:${id}` }, async () => {
      const que = await cambiarGol(b, id, gol);
      await auditar(quien, gol ? "gol_metido" : "gol_quitado", String(id));
      const rev = await revisar(b, id, false);
      return { mensaje: `${que}${nuevaNota(rev)}`, enlace: `/marcas/${b.slug}/posts/${id}` };
    });
    return { ok: true, message: `${gol ? "Metiendo gol" : "Quitando el gol"}. Puedes seguir en otra pantalla; el aviso de abajo te dice cuando termine.` };
  } catch (e) {
    return fallo(e);
  }
}

/* ---------- Segunda revisión ---------- */

/** Calificación en palabras para el aviso: "Nueva calificación: 8/10, 2 observación(es)." */
const nuevaNota = (r: { calificacion: number; observaciones: unknown[]; error?: string }) =>
  r.error ? " La revisión de calidad no se pudo hacer." : ` Nueva calificación: ${r.calificacion}/10${r.observaciones.length ? `, ${r.observaciones.length} observación(es)` : ", sin observaciones"}.`;

/* ---------- Anuncios ---------- */

async function adDeMarca(slug: string, id: number) {
  const b = await marca(slug);
  const ad = await getAd(id);
  if (!ad || ad.brand_id !== b.id) throw new Error("Anuncio no encontrado.");
  return { b, ad };
}

/** Rehace una variante con el comentario de quien la revisa. */
export async function corregirVarianteDe(slug: string, id: number, orden: number, _: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  try {
    const { b, ad } = await adDeMarca(slug, id);
    const comentario = texto(fd, "comentario").slice(0, 1000);
    if (comentario.length < 3) return { error: "Escribe qué quieres que cambie." };
    if (!(await getSecret("anthropic_api_key"))) return { error: SIN_LLAVE };
    const quien = await sesion();
    await lanzar({ brandId: b.id, usuarioId: quien.id, titulo: `Corregir variante ${orden}: ${ad.nombre.slice(0, 40)}`, clave: `ad:${id}` }, async () => {
      const que = await corregirVariante(b, id, orden, comentario);
      await auditar(quien, "ad_corregido", `${id}:${orden}`);
      const rev = await revisarVariante(b, id, orden, false);
      return { mensaje: `${que}${nuevaNota(rev)}`, enlace: `/marcas/${b.slug}/ads/${id}?v=${orden}` };
    });
    return { ok: true, message: "Corrigiendo la variante. El aviso de abajo te dice cuando termine." };
  } catch (e) {
    return fallo(e);
  }
}

/** Guarda los textos de una variante editados a mano. */
export async function guardarCopyAd(slug: string, id: number, orden: number, _: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  try {
    await adDeMarca(slug, id);
    const enCurso = await ocupado(`ad:${id}`);
    if (enCurso) return { error: mensajeOcupado(enCurso) };
    const lineas = (k: string) => texto(fd, k).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    const copy = CopyAd.parse({
      meta: { texto_principal: texto(fd, "meta_texto"), titular: texto(fd, "meta_titular"), descripcion: texto(fd, "meta_descripcion"), cta: texto(fd, "meta_cta") || "Más información" },
      linkedin: { texto: texto(fd, "li_texto"), titular: texto(fd, "li_titular"), descripcion: texto(fd, "li_descripcion"), cta: texto(fd, "li_cta") || "Más información" },
      google: { titulares: lineas("g_titulares").slice(0, 15), titular_largo: texto(fd, "g_titular_largo"), descripciones: lineas("g_descripciones").slice(0, 5), nombre_empresa: texto(fd, "g_empresa") },
    });
    await run("UPDATE ad_variantes SET copy_json = ?, actualizado_en = datetime('now') WHERE ad_id = ? AND orden = ?", JSON.stringify(copy), id, orden);
    await registrar("ad_textos", `${id}:${orden}`);
    refresh();
    return { ok: true, message: "Textos guardados." };
  } catch (e) {
    return fallo(e);
  }
}

/** Revisa la calidad de una variante (solo propone; no cambia nada). */
export async function revisarVarianteDe(slug: string, id: number, orden: number): Promise<FormState> {
  await sesion();
  try {
    const { b, ad } = await adDeMarca(slug, id);
    if (!(await getSecret("anthropic_api_key"))) return { error: SIN_LLAVE };
    const quien = await sesion();
    await lanzar({ brandId: b.id, usuarioId: quien.id, titulo: `Revisar variante ${orden}: ${ad.nombre.slice(0, 40)}`, clave: `ad:${id}` }, async () => {
      const r = await revisarVariante(b, id, orden, false);
      if (r.error) throw new Error(r.error);
      return { mensaje: `Calificación ${r.calificacion}/10. ${r.observaciones.length ? `${r.observaciones.length} observación(es).` : "Sin observaciones."}`, enlace: `/marcas/${b.slug}/ads/${id}?v=${orden}` };
    });
    return { ok: true, message: "Revisando la variante. El aviso de abajo te dice cuando termine." };
  } catch (e) {
    return fallo(e);
  }
}

export async function aprobarAd(slug: string, id: number, aprobar: boolean): Promise<FormState> {
  await sesion();
  try {
    await adDeMarca(slug, id);
    const yo = await sesion();
    if (aprobar) await run("UPDATE ads SET estado = 'aprobado', aprobado_por_id = ?, aprobado_en = datetime('now','localtime'), actualizado_en = datetime('now') WHERE id = ? AND estado = 'borrador'", yo.id, id);
    else await run("UPDATE ads SET estado = 'borrador', aprobado_por_id = NULL, aprobado_en = NULL, actualizado_en = datetime('now') WHERE id = ?", id);
    await registrar(aprobar ? "ad_aprobado" : "ad_borrador", String(id));
    refresh();
    return { ok: true, message: aprobar ? "Anuncio aprobado." : "Anuncio regresó a borrador." };
  } catch (e) {
    return fallo(e);
  }
}

export async function regenerarAd(slug: string, id: number, cuantas: number): Promise<FormState> {
  await sesion();
  try {
    const { b, ad } = await adDeMarca(slug, id);
    if (!(await getSecret("anthropic_api_key"))) return { error: SIN_LLAVE };
    const quien = await sesion();
    await run("UPDATE ads SET estado = 'generando', error = NULL, aprobado_por_id = NULL, aprobado_en = NULL WHERE id = ?", id);
    await lanzar({ brandId: b.id, usuarioId: quien.id, titulo: `Anuncio: ${ad.nombre.slice(0, 50)}`, clave: `ad:${id}` }, async () => {
      const n = await generarAd(b, id, Math.max(1, Math.min(4, cuantas)));
      return { mensaje: `${n} variante(s) nuevas.`, enlace: `/marcas/${b.slug}/ads/${id}` };
    });
    refresh();
    return { ok: true, message: "Generando variantes nuevas." };
  } catch (e) {
    return fallo(e);
  }
}

export async function eliminarAd(slug: string, id: number): Promise<FormState> {
  await sesion();
  const { b } = await adDeMarca(slug, id);
  await borrarAd(id);
  await registrar("ad_eliminado", String(id));
  redirect(`/marcas/${b.slug}/ads`);
}
