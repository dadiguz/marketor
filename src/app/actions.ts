"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { get, json, run } from "@/lib/db";
import type { AccionTarea } from "@/lib/tareas";
import { quien as sesion, usuarioPorId } from "@/lib/sesion";
import { signIn, signOut } from "@/auth";
import { AuthError } from "next-auth";
import { deleteSecret, setSecret } from "@/lib/secrets";
import { validateApiKey } from "@/lib/llm";
import { REDES, type Red } from "@/lib/marca";
import { getPost } from "@/lib/posts";
import { crearCuentas, paginasDe } from "@/lib/meta";
import { asignarCuenta, proveedorDe, quitarCuenta, type Proveedor } from "@/lib/cuentas";
import { borrarCredenciales, guardarCredenciales } from "@/lib/linkedin";
import { probarAlmacen } from "@/lib/almacen";
import { probarPexels } from "@/lib/stock";
import { ErrorServicio, marcaOError, persona } from "@/lib/servicios/comun";
import {
  aplicarPropuestasPost, avisoPublicacionDe, cambiarEstadoPost, corregirLaminaPost, crearPostManual as crearPostManualS, descartarPropuestaPost, editarPost,
  asignarPost, asignarPosts, borrarDeRedPost, eliminarPost as eliminarPostS, eliminarPosts as eliminarPostsS, generarDesdeTopic, meterGolPost, proponerPostsDe as proponerPostsS, publicarPost,
  regenerarPost, resultadosPost, revisarPost,
} from "@/lib/servicios/posts";
import {
  agregarFuente as agregarFuenteS, crearTopic as crearTopicS, estadoTopic as estadoTopicS, leerFuentesDe, leerGratis as leerGratisS, proponerTopicsDe, quitarFuente as quitarFuenteS,
} from "@/lib/servicios/topics";
import { aceptarSemana as aceptarSemanaS, asignarSemana, descartarSemana as descartarSemanaS, proponerSemana as proponerSemanaS, quitarDeSemana as quitarDeSemanaS } from "@/lib/servicios/semana";
import {
  aprobarAnuncio, asignarAnuncio, corregirVarianteAd, editarTextosAd, eliminarAnuncio, regenerarAnuncio, revisarVarianteAd,
} from "@/lib/servicios/anuncios";
import {
  asignarMarca, borrarArchivo as borrarArchivoS, crearMarca as crearMarcaS, editarMarca, eliminarMarca as eliminarMarcaS, guardarRedes as guardarRedesS, leerReferencias as leerReferenciasS,
  quitarReferencia as quitarReferenciaS,
} from "@/lib/servicios/marcas";
import { asignarCuentaDe, avisoPermisos, guardarPublicacionDe, probarCuentaDe as probarCuentaS } from "@/lib/servicios/cuentas";
import { agentePorNombre, crearLlave, revocarLlave, type Permiso } from "@/lib/llaves";

export type FormState = { ok?: boolean; error?: string; message?: string; enlace?: { href: string; label: string } } | null;

const texto = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const lineas = (fd: FormData, k: string) => texto(fd, k).split(/\r?\n/).map((l) => l.replace(/^\s*[-*]\s*/, "").trim()).filter(Boolean);
const fallo = (e: unknown): FormState => ({ error: e instanceof Error ? e.message : String(e) });

/** Deja constancia de una acción, ligada a la persona. */
async function registrar(que: string, detalle = "") {
  const u = await sesion();
  await run("INSERT INTO audit_log (quien, que, detalle, usuario_id) VALUES (?, ?, ?, ?)", u.nombre, que, detalle, u.id);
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
  const yo = persona(await sesion());
  let slug: string;
  try {
    const cuenta = Number(fd.get("cuenta")) || null;
    slug = (await crearMarcaS(yo, { nombre: texto(fd, "nombre"), cuenta })).slug;
  } catch (e) {
    return fallo(e);
  }
  redirect(`/marcas/${slug}/marca`);
}

export async function guardarMarca(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    const b = await marcaOError(slug);
    await editarMarca(yo, b, {
      nombre: texto(fd, "nombre"),
      descripcion: texto(fd, "descripcion"),
      voz: texto(fd, "voz"),
      sitio: texto(fd, "sitio"),
      colores: { fondo: texto(fd, "color_fondo"), texto: texto(fd, "color_texto"), acento: texto(fd, "color_acento"), acento2: texto(fd, "color_acento2"), claro: texto(fd, "color_claro") },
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
    refresh();
    return { ok: true, message: "Marca guardada." };
  } catch (e) {
    return fallo(e);
  }
}

export async function guardarRedes(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    const b = await marcaOError(slug);
    await guardarRedesS(
      yo, b,
      (Object.keys(REDES) as Red[]).map((red) => ({
        red,
        activa: fd.get(`${red}_activa`) === "on",
        idioma: (texto(fd, `${red}_idioma`) || "es") as "es" | "en",
        dias: [1, 2, 3, 4, 5, 6, 7].filter((d) => fd.get(`${red}_dia_${d}`) === "on"),
        hora: texto(fd, `${red}_hora`) || "10:00",
        aprobacion: texto(fd, `${red}_aprobacion`) !== "automatica",
      })),
    );
    refresh();
    return { ok: true, message: "Redes guardadas." };
  } catch (e) {
    return fallo(e);
  }
}

export async function borrarArchivo(slug: string, carpeta: "logos" | "fotos" | "fuentes", nombre: string): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await borrarArchivoS(yo, await marcaOError(slug), carpeta, nombre);
  } catch (e) {
    return fallo(e);
  }
  refresh();
  return { ok: true, message: `Se quitó ${nombre}.` };
}

export async function eliminarMarca(slug: string): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    // Las cuentas de redes no son de la marca: siguen conectadas para las demás.
    await eliminarMarcaS(yo, await marcaOError(slug));
  } catch (e) {
    if (!(e instanceof ErrorServicio && e.status === 404)) return fallo(e);
  }
  redirect("/");
}

/* ---------- Topics y fuentes ---------- */

export async function crearTopic(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    const titulo = texto(fd, "titulo");
    await crearTopicS(yo, await marcaOError(slug), { titulo, notas: texto(fd, "notas"), tipo: texto(fd, "tipo"), pilar: Number(fd.get("pilar")) || null, url: texto(fd, "url") });
    refresh();
    return { ok: true, message: `Topic agregado: “${titulo.slice(0, 60)}”.` };
  } catch (e) {
    return fallo(e);
  }
}

export async function estadoTopic(slug: string, id: number, estado: "nuevo" | "descartado"): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await estadoTopicS(yo, await marcaOError(slug), id, estado);
    refresh();
    return { ok: true, message: estado === "descartado" ? "Topic descartado." : "Topic restaurado." };
  } catch (e) {
    return fallo(e);
  }
}

export async function agregarFuente(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    const r = await agregarFuenteS(yo, await marcaOError(slug), { tipo: texto(fd, "tipo"), valor: texto(fd, "valor"), nombre: texto(fd, "nombre"), dailydev: texto(fd, "dailydev") });
    refresh();
    if (!r.lectura) return { ok: true, message: "Fuente de X agregada. Se lee cuando pulses “Leer”; cada lectura tiene costo." };
    return r.lectura.errores.length ? { error: `Fuente agregada, pero no se pudo leer. ${r.lectura.errores[0]}` } : { ok: true, message: `Fuente agregada: ${r.lectura.nuevos} topics nuevos.` };
  } catch (e) {
    return fallo(e);
  }
}

export async function quitarFuente(slug: string, id: number): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await quitarFuenteS(yo, await marcaOError(slug), id);
    refresh();
    return { ok: true, message: "Fuente quitada. Sus topics se conservan." };
  } catch (e) {
    return fallo(e);
  }
}

export async function leerFuentesAhora(slug: string, soloId?: number): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    // En pantalla, el costo de X ya se confirmó con el diálogo del botón.
    const r = await leerFuentesDe(yo, await marcaOError(slug), soloId, true);
    refresh();
    if (r.errores.length) return { error: `${r.nuevos} topics nuevos. No se pudo leer: ${r.errores.join(" · ")}` };
    return { ok: true, message: r.nuevos ? `${r.nuevos} topics nuevos.` : "Sin novedades en las fuentes." };
  } catch (e) {
    return fallo(e);
  }
}

/** Lee todas las fuentes que no cobran por lectura (RSS y daily.dev). Las de X se leen una por una, con confirmación. */
export async function leerGratis(slug: string): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    const { nuevos, errores } = await leerGratisS(yo, await marcaOError(slug));
    refresh();
    if (errores.length) return { error: `${nuevos} topics nuevos. No se pudo leer: ${errores.join(" · ")}` };
    return { ok: true, message: nuevos ? `${nuevos} topics nuevos.` : "Sin novedades en las fuentes." };
  } catch (e) {
    return fallo(e);
  }
}

/* ---------- Generar ---------- */

export async function generar(slug: string, topicId: number, _: FormState, fd: FormData): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    const redes = (Object.keys(REDES) as Red[]).filter((r) => fd.get(`red_${r}`) === "on");
    const { ids } = await generarDesdeTopic(yo, await marcaOError(slug), topicId, redes, fd.get("gol") === "on");
    refresh();
    return { ok: true, message: `Generando ${ids.length} post(s). Puedes seguir en otra pantalla; el aviso de abajo te dice cuando termine.` };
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
  const yo = persona(await sesion());
  try {
    await proponerSemanaS(yo, await marcaOError(slug), texto(fd, "semana"), fd.get("gol") === "on");
  } catch (e) {
    return fallo(e);
  }
  // La propuesta se va llenando en su pestaña mientras Claude trabaja.
  redirect(`/marcas/${slug}/calendario/propuesta`);
}

/** Acepta la propuesta abierta: sus posts entran al calendario. */
export async function aceptarSemana(slug: string): Promise<FormState> {
  const yo = persona(await sesion());
  let mes: string;
  try {
    mes = (await aceptarSemanaS(yo, await marcaOError(slug))).propuesta.semana.slice(0, 7);
  } catch (e) {
    return fallo(e);
  }
  redirect(`/marcas/${slug}/calendario?mes=${mes}`);
}

/** Descarta la propuesta abierta: borra sus posts y libera sus topics. */
export async function descartarSemana(slug: string): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await descartarSemanaS(yo, await marcaOError(slug));
  } catch (e) {
    return fallo(e);
  }
  redirect(`/marcas/${slug}/calendario`);
}

/** Quita un post de la propuesta abierta. */
export async function quitarDeSemana(slug: string, postId: number): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await quitarDeSemanaS(yo, await marcaOError(slug), postId);
  } catch (e) {
    return fallo(e);
  }
  refresh();
  return { ok: true, message: "Post quitado de la propuesta." };
}

/** Propone posts: tantos temas como se pidan, cada uno en las redes marcadas. Corre en segundo plano. */
export async function proponerPostsDe(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    const redes = (Object.keys(REDES) as Red[]).filter((r) => fd.get(`red_${r}`) === "on");
    await proponerPostsS(yo, await marcaOError(slug), Number(texto(fd, "cuantos")), redes, fd.get("gol") === "on");
    return { ok: true, message: "Proponiendo posts. Puedes seguir en otra pantalla; el aviso de abajo te dice cuando termine." };
  } catch (e) {
    return fallo(e);
  }
}

/* ---------- Posts ---------- */

export async function crearPostManual(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  const yo = persona(await sesion());
  let id: number;
  try {
    id = await crearPostManualS(yo, await marcaOError(slug), texto(fd, "red"));
  } catch (e) {
    return fallo(e);
  }
  redirect(`/marcas/${slug}/posts/${id}`);
}

export async function guardarPost(slug: string, id: number, _: FormState, fd: FormData): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    let diseno: unknown;
    try {
      diseno = JSON.parse(texto(fd, "diseno"));
    } catch {
      return { error: "No se pudo leer el diseño de la imagen." };
    }
    const version = Number(texto(fd, "version")) || undefined;
    const r = await editarPost(
      yo, await marcaOError(slug), id,
      { titulo: texto(fd, "titulo"), copy: texto(fd, "copy"), tipo: texto(fd, "tipo"), pilar: Number(fd.get("pilar")) || null, fecha: texto(fd, "fecha") || null, hora: texto(fd, "hora") || null, diseno },
      version,
    );
    refresh();
    if (r.sinFoto) return { ok: true, message: `Guardado. No se encontró foto para ${r.sinFoto} lámina(s); prueba con otra búsqueda.` };
    return { ok: true, message: r.cambioImagen ? "Guardado. La imagen se volvió a generar." : "Guardado." };
  } catch (e) {
    return fallo(e);
  }
}

export async function cambiarEstado(slug: string, id: number, a: "aprobado" | "borrador" | "publicado"): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    const b = await marcaOError(slug);
    const message = await cambiarEstadoPost(yo, b, id, a);
    const aviso = a === "aprobado" ? await avisoPublicacionDe(b, (await getPost(id))!) : null;
    refresh();
    return { ok: true, message, enlace: aviso?.enlace ?? undefined };
  } catch (e) {
    return fallo(e);
  }
}

/** Vuelve a pedirle el post a Claude con el mismo topic, red y fecha. */
export async function regenerar(slug: string, id: number): Promise<FormState> {
  const yo = persona(await sesion());
  let nuevo: number;
  try {
    nuevo = await regenerarPost(yo, await marcaOError(slug), id);
  } catch (e) {
    return fallo(e);
  }
  redirect(`/marcas/${slug}/posts/${nuevo}`);
}

export async function eliminarPost(slug: string, id: number): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await eliminarPostS(yo, await marcaOError(slug), id);
  } catch (e) {
    // Si ya no existe, se vuelve a la lista como antes.
    if (!(e instanceof ErrorServicio && e.status === 404)) return fallo(e);
  }
  redirect(`/marcas/${slug}/posts`);
}

/** Elimina varios posts de una vez (selección en la lista de Posts). */
export async function eliminarPosts(slug: string, ids: number[]): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    const { eliminados, ocupados } = await eliminarPostsS(yo, await marcaOError(slug), ids);
    const n = eliminados.length;
    refresh();
    const aparte = ocupados.length ? ` ${ocupados.length} no se eliminaron porque Claude los está trabajando.` : "";
    return n ? { ok: true, message: `${n} post(s) eliminados.${aparte}` } : { error: ocupados.length ? `No se eliminó nada: Claude está trabajando ${ocupados.length === 1 ? "ese post" : "esos posts"}. Espera a que termine.` : "No se eliminó nada: esos posts ya no existen." };
  } catch (e) {
    return fallo(e);
  }
}

/* ---------- Referencias ---------- */

export async function leerReferencias(slug: string): Promise<FormState> {
  const yo = persona(await sesion());
  const n = await leerReferenciasS(yo, await marcaOError(slug));
  refresh();
  return n ? { ok: true, message: `Leyendo ${n} referencia(s) con Claude.` } : { ok: true, message: "Todas las referencias ya están leídas." };
}

export async function quitarReferencia(slug: string, id: number): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await quitarReferenciaS(yo, await marcaOError(slug), id);
  } catch (e) {
    // Si ya no estaba, queda igual de quitada.
    if (!(e instanceof ErrorServicio && e.status === 404)) return fallo(e);
  }
  refresh();
  return { ok: true, message: "Referencia quitada." };
}

/* ---------- Publicación ---------- */

/**
 * Publica ya en la red. No refresca la página: el cuadro de "Publicar ahora" muestra el resultado y refresca al cerrarse
 * (si refrescara aquí, el post saldría de la lista y el cuadro desaparecería sin mostrar nada).
 */
export async function publicarAhora(slug: string, id: number): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    const { enlace } = await publicarPost(yo, await marcaOError(slug), id);
    return { ok: true, message: "Publicado.", enlace: enlace ? { href: enlace, label: "Ver publicación" } : undefined };
  } catch (e) {
    return fallo(e);
  }
}

/**
 * Borra de la red lo publicado; el post vuelve a borrador. Como "Publicar ahora", no refresca: el cuadro muestra el
 * resultado y refresca al cerrarse.
 */
export async function borrarDeRed(slug: string, id: number): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    const r = await borrarDeRedPost(yo, await marcaOError(slug), id);
    return { ok: true, message: r.resultado === "no_existia" ? `Ya no estaba en ${REDES[r.red]}: el post volvió a borrador.` : `Borrado de ${REDES[r.red]}. El post volvió a borrador.` };
  } catch (e) {
    return fallo(e);
  }
}

/** Lee de nuevo las estadísticas del post en su red (con "si_vieja", solo si la lectura tiene más de una hora). */
export async function actualizarResultados(slug: string, id: number, cuando: "siempre" | "si_vieja" = "siempre"): Promise<FormState> {
  await sesion();
  try {
    const r = await resultadosPost(await marcaOError(slug), id, cuando === "siempre" ? true : "si_vieja");
    if (cuando === "siempre") refresh();
    return r?.error ? { error: r.error } : { ok: true, message: "Resultados actualizados." };
  } catch (e) {
    return fallo(e);
  }
}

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
    if (slug && ids.length === 1) await asignarCuenta((await marcaOError(slug)).id, ids[0]);
    await registrar("cuenta_conectada", paginas.map((p) => p.nombre).join(", "));
    refresh();
    const nombres = paginas.map((p) => `“${p.nombre}”${p.igUsuario ? ` (@${p.igUsuario})` : ""}`).join(", ");
    return { ok: true, message: `${paginas.length === 1 ? "Conectada la página" : `Conectadas ${paginas.length} páginas:`} ${nombres}.${slug && ids.length > 1 ? " Elige cuál usa esta marca." : ""}` };
  } catch (e) {
    return fallo(e);
  }
}

/** La marca usa esta cuenta (o ninguna de ese proveedor). */
export async function elegirCuenta(slug: string, proveedor: Proveedor, _: FormState, fd: FormData): Promise<FormState> {
  const yo = persona(await sesion());
  const id = Number(fd.get("cuenta")) || null;
  try {
    await asignarCuentaDe(yo, await marcaOError(slug), id, proveedor);
  } catch (e) {
    return fallo(e);
  }
  refresh();
  return { ok: true, message: id ? "Cuenta asignada a la marca." : "La marca ya no usa ninguna cuenta." };
}

/** Desde Cuentas: esta marca usa esta cuenta (de su proveedor). La publicación automática queda apagada. */
export async function usarCuentaEn(cuentaId: number, slug: string): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    const b = await marcaOError(slug);
    const proveedor = await proveedorDe(cuentaId);
    if (!proveedor) return { error: "Esa cuenta ya no existe." };
    await asignarCuentaDe(yo, b, cuentaId, proveedor);
    refresh();
    return {
      ok: true,
      message: `${b.nombre} ya usa esta cuenta. La publicación automática empieza apagada: enciéndela para que lo agendado salga solo.`,
      enlace: { href: `/marcas/${b.slug}/marca#${proveedor === "linkedin" ? "linkedin" : "meta"}`, label: "Encenderla en Marca y redes" },
    };
  } catch (e) {
    return fallo(e);
  }
}

export async function quitarCuentaDe(id: number): Promise<FormState> {
  await sesion();
  if (!(await quitarCuenta(id))) return { error: "Alguna marca usa esta cuenta. Cámbiala en esas marcas antes de quitarla." };
  await registrar("cuenta_quitada", String(id));
  refresh();
  return { ok: true, message: "Cuenta quitada y sus tokens borrados." };
}

export async function probarCuentaDe(id: number): Promise<FormState> {
  const yo = persona(await sesion());
  let r: Awaited<ReturnType<typeof probarCuentaS>>;
  try {
    r = await probarCuentaS(yo, id);
  } catch (e) {
    return fallo(e);
  }
  refresh();
  if (r.error) return { error: `La cuenta no responde: ${r.error}` };
  if (!r.permisos) return { ok: true, message: "La cuenta funciona." };
  const aviso = avisoPermisos(r.permisos);
  return aviso ? { ok: true, message: `La cuenta funciona para publicar. ${aviso}` } : { ok: true, message: "La cuenta funciona y su token tiene read_insights: se pueden leer las estadísticas." };
}

export async function guardarPublicacion(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  const yo = persona(await sesion());
  let auto: { facebook: boolean; instagram: boolean };
  try {
    auto = await guardarPublicacionDe(yo, await marcaOError(slug), { facebook: fd.get("auto_facebook") === "on", instagram: fd.get("auto_instagram") === "on" });
  } catch (e) {
    return fallo(e);
  }
  refresh();
  const on = [auto.facebook && "Facebook", auto.instagram && "Instagram"].filter(Boolean);
  return { ok: true, message: on.length ? `Publicación automática encendida en ${on.join(" e ")}.` : "Publicación automática apagada en Facebook e Instagram: se publica a mano." };
}

export async function guardarPublicacionLinkedIn(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  const yo = persona(await sesion());
  let auto: { linkedin: boolean };
  try {
    auto = await guardarPublicacionDe(yo, await marcaOError(slug), { linkedin: fd.get("auto_linkedin") === "on" });
  } catch (e) {
    return fallo(e);
  }
  refresh();
  return { ok: true, message: auto.linkedin ? "Publicación automática encendida en LinkedIn." : "Publicación automática apagada en LinkedIn: se publica a mano." };
}

/* ---------- LinkedIn: la app de desarrollador ---------- */

export async function guardarAppLinkedIn(_: FormState, fd: FormData): Promise<FormState> {
  await sesion();
  const clientId = texto(fd, "clientId");
  const clientSecret = texto(fd, "clientSecret");
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(clientId)) return { error: "El Client ID son letras y números, sin espacios." };
  if (clientSecret.length < 4 || /\s/.test(clientSecret)) return { error: "Pega el Client Secret (Primary Client Secret) de la app." };
  await guardarCredenciales({ clientId, clientSecret });
  await registrar("linkedin_app_guardada", clientId);
  refresh();
  return { ok: true, message: "Credenciales de LinkedIn guardadas. Ahora pulsa “Conectar LinkedIn”." };
}

export async function borrarAppLinkedIn(): Promise<FormState> {
  await sesion();
  await borrarCredenciales();
  await registrar("linkedin_app_borrada");
  refresh();
  return { ok: true, message: "Credenciales de LinkedIn borradas. Las cuentas conectadas siguen publicando hasta que venza su token." };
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
  const yo = persona(await sesion());
  try {
    await revisarPost(yo, await marcaOError(slug), id, corregir);
    return { ok: true, message: "Revisando. Puedes seguir en otra pantalla; el aviso de abajo te dice cuando termine." };
  } catch (e) {
    return fallo(e);
  }
}


/**
 * «Reintentar» del modal de la página del post: vuelve a pedir lo mismo que falló. Una generación (`tarea` null) se
 * pide de nuevo como «Volver a generar» y lleva al post nuevo; una tarea se relanza con lo que se pidió.
 */
export async function reintentarTrabajo(slug: string, id: number, tarea: number | null): Promise<FormState> {
  const yo = persona(await sesion());
  if (tarea === null) return await regenerar(slug, id);
  try {
    const b = await marcaOError(slug);
    const t = await get<{ accion: string | null }>("SELECT accion FROM tareas WHERE id = ? AND clave = ? AND estado = 'fallida'", tarea, `post:${id}`);
    const a = json<AccionTarea | null>(t?.accion, null);
    if (!a) return { error: "Este trabajo no se puede repetir desde aquí. Pídelo de nuevo con su botón." };
    if (a.tipo === "revisar") await revisarPost(yo, b, id, a.corregir);
    else if (a.tipo === "segunda_revision") await revisarPost(yo, b, id, false);
    else if (a.tipo === "lamina") await corregirLaminaPost(yo, b, id, a.n, a.comentario);
    else await meterGolPost(yo, b, id, a.gol);
    return { ok: true };
  } catch (e) {
    return fallo(e);
  }
}

/** Aplica una propuesta de la revisión (o todas las pendientes con "todas"). */
export async function aplicarPropuesta(slug: string, id: number, cual: string): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    const r = await aplicarPropuestasPost(yo, await marcaOError(slug), id, cual === "todas" ? "todas" : [cual]);
    refresh();
    return { ok: true, message: `${r.aplicadas === 1 ? "Propuesta aplicada" : `${r.aplicadas} propuestas aplicadas`}.${r.sinFoto ? ` No se encontró foto para ${r.sinFoto} lámina(s).` : ""} Claude vuelve a revisar el post.` };
  } catch (e) {
    refresh();
    return fallo(e);
  }
}

export async function descartarPropuestaDe(slug: string, id: number, cual: string): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await descartarPropuestaPost(yo, await marcaOError(slug), id, cual);
    refresh();
    return { ok: true, message: "Propuesta descartada." };
  } catch (e) {
    return fallo(e);
  }
}

/** Rehace una lámina con el comentario de quien la revisa. Las demás no cambian. */
export async function corregirLaminaDe(slug: string, id: number, n: number, _: FormState, fd: FormData): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await corregirLaminaPost(yo, await marcaOError(slug), id, n, texto(fd, "comentario"));
    return { ok: true, message: `Corrigiendo la lámina ${n}. Puedes seguir en otra pantalla; el aviso de abajo te dice cuando termine.` };
  } catch (e) {
    return fallo(e);
  }
}

/** Claude busca en la web, cruza con las fuentes guardadas y deja tres topics propuestos. */
export async function proponerTopics(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await proponerTopicsDe(yo, await marcaOError(slug), Number(texto(fd, "cuantos")));
    return { ok: true, message: "Buscando temas. Puedes seguir en otra pantalla; el aviso de abajo te dice cuando termine." };
  } catch (e) {
    return fallo(e);
  }
}

/** Pone o quita el "gol" de un post: Claude reescribe el texto para mencionar (o dejar de mencionar) a la marca. */
export async function meterGol(slug: string, id: number, gol: boolean): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await meterGolPost(yo, await marcaOError(slug), id, gol);
    return { ok: true, message: `${gol ? "Metiendo gol" : "Quitando el gol"}. Puedes seguir en otra pantalla; el aviso de abajo te dice cuando termine.` };
  } catch (e) {
    return fallo(e);
  }
}

/* ---------- Anuncios ---------- */

/** Rehace una variante con el comentario de quien la revisa. */
export async function corregirVarianteDe(slug: string, id: number, orden: number, _: FormState, fd: FormData): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await corregirVarianteAd(yo, await marcaOError(slug), id, orden, texto(fd, "comentario"));
    return { ok: true, message: "Corrigiendo la variante. El aviso de abajo te dice cuando termine." };
  } catch (e) {
    return fallo(e);
  }
}

/** Guarda los textos de una variante editados a mano. */
export async function guardarCopyAd(slug: string, id: number, orden: number, _: FormState, fd: FormData): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    const lineas = (k: string) => texto(fd, k).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    const version = Number(texto(fd, "version")) || undefined;
    await editarTextosAd(
      yo, await marcaOError(slug), id, orden,
      {
        meta: { texto_principal: texto(fd, "meta_texto"), titular: texto(fd, "meta_titular"), descripcion: texto(fd, "meta_descripcion"), cta: texto(fd, "meta_cta") || "Más información" },
        linkedin: { texto: texto(fd, "li_texto"), titular: texto(fd, "li_titular"), descripcion: texto(fd, "li_descripcion"), cta: texto(fd, "li_cta") || "Más información" },
        google: { titulares: lineas("g_titulares").slice(0, 15), titular_largo: texto(fd, "g_titular_largo"), descripciones: lineas("g_descripciones").slice(0, 5), nombre_empresa: texto(fd, "g_empresa") },
      },
      version,
    );
    refresh();
    return { ok: true, message: "Textos guardados." };
  } catch (e) {
    return fallo(e);
  }
}

/** Revisa la calidad de una variante (solo propone; no cambia nada). */
export async function revisarVarianteDe(slug: string, id: number, orden: number): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await revisarVarianteAd(yo, await marcaOError(slug), id, orden);
    return { ok: true, message: "Revisando la variante. El aviso de abajo te dice cuando termine." };
  } catch (e) {
    return fallo(e);
  }
}

export async function aprobarAd(slug: string, id: number, aprobar: boolean): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await aprobarAnuncio(yo, await marcaOError(slug), id, aprobar);
    refresh();
    return { ok: true, message: aprobar ? "Anuncio aprobado." : "Anuncio regresó a borrador." };
  } catch (e) {
    return fallo(e);
  }
}

export async function regenerarAd(slug: string, id: number, cuantas: number): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await regenerarAnuncio(yo, await marcaOError(slug), id, cuantas);
    refresh();
    return { ok: true, message: "Generando variantes nuevas." };
  } catch (e) {
    return fallo(e);
  }
}

export async function eliminarAd(slug: string, id: number): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await eliminarAnuncio(yo, await marcaOError(slug), id);
  } catch (e) {
    if (!(e instanceof ErrorServicio && e.status === 404)) return fallo(e);
  }
  redirect(`/marcas/${slug}/ads`);
}

/* ---------- Responsables ---------- */

/** Nombre de una persona para el aviso ("Ahora lo lleva Ana."). */
async function nombreDe(id: number | null): Promise<string> {
  if (id === null) return "";
  return (await usuarioPorId(id))?.nombre ?? "esa persona";
}

const avisoAsignado = async (id: number | null, yo: number | null, que: string) =>
  id === null ? `${que} quedó sin responsable.` : id === yo ? `Ahora ${que.toLowerCase()} es tuyo.` : `Ahora ${que.toLowerCase()} lo lleva ${await nombreDe(id)}.`;

export async function asignarMarcaDe(slug: string, usuarioId: number | null): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await asignarMarca(yo, await marcaOError(slug), usuarioId);
    refresh();
    return { ok: true, message: usuarioId === null ? "La marca quedó sin responsable." : usuarioId === yo.id ? "Ahora llevas esta marca." : `Ahora la marca la lleva ${await nombreDe(usuarioId)}.` };
  } catch (e) {
    return fallo(e);
  }
}

export async function asignarPostDe(slug: string, id: number, usuarioId: number | null): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await asignarPost(yo, await marcaOError(slug), id, usuarioId);
    refresh();
    return { ok: true, message: await avisoAsignado(usuarioId, yo.id, "El post") };
  } catch (e) {
    return fallo(e);
  }
}

export async function asignarPostsDe(slug: string, ids: number[], usuarioId: number | null): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    const n = await asignarPosts(yo, await marcaOError(slug), ids, usuarioId);
    refresh();
    if (!n) return { ok: true, message: "No cambió nada: esos posts ya estaban así." };
    return { ok: true, message: usuarioId === null ? `${n} post(s) quedaron sin asignar.` : `${n} post(s) asignados a ${usuarioId === yo.id ? "ti" : await nombreDe(usuarioId)}.` };
  } catch (e) {
    return fallo(e);
  }
}

export async function asignarAnuncioDe(slug: string, id: number, usuarioId: number | null): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await asignarAnuncio(yo, await marcaOError(slug), id, usuarioId);
    refresh();
    return { ok: true, message: await avisoAsignado(usuarioId, yo.id, "El anuncio") };
  } catch (e) {
    return fallo(e);
  }
}

export async function asignarSemanaDe(slug: string, usuarioId: number | null): Promise<FormState> {
  const yo = persona(await sesion());
  try {
    await asignarSemana(yo, await marcaOError(slug), usuarioId);
    refresh();
    return { ok: true, message: usuarioId === null ? "La semana quedó sin asignar." : usuarioId === yo.id ? "Ahora la semana es tuya, con sus posts." : `Ahora la semana la lleva ${await nombreDe(usuarioId)}, con sus posts.` };
  } catch (e) {
    return fallo(e);
  }
}
