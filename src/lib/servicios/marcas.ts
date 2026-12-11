import fs from "node:fs";
import path from "node:path";
import { all, get, run } from "../db";
import { hoy } from "../fechas";
import {
  archivosDe, BrandDocSchema, borrarMarca, docVacio, extensionValida, getBrand, guardarDoc, importarMarca, leerDoc, REDES, redesDe, type Brand, type BrandDoc, type Red,
} from "../marca";
import { huecos, listarPosts as postsDeMarca } from "../posts";
import { analizarPendientes, borrarRef, guardarRef, leyendoRefs, listarRefs } from "../referencias";
import { carpetaMarca } from "../paths";
import { nombreSeguro, slugify } from "../text";
import { getSecret } from "../secrets";
import { asignarCuenta, conexionesDe, listarCuentas, redesAuto } from "../cuentas";
import { borrarAd } from "../ads";
import { esPersona } from "../responsables";
import { auditar, ErrorServicio, SIN_PUBLICAR, type Quien } from "./comun";
import { postApi } from "./posts";

/** Marcas: lo que hacen la pantalla y la API. Conectar cuentas y las llaves de servicios se quedan en pantalla. */

export type BrandConDueno = Brand & { creado_por_id?: number | null; responsable_id?: number | null };

export const CARPETAS = ["logos", "fotos", "fuentes", "referencias"] as const;
export type Carpeta = (typeof CARPETAS)[number];

const archivo = (slug: string, carpeta: Carpeta, nombre: string, w?: number) => `/api/v1/archivo/marcas/${slug}/${carpeta}/${encodeURIComponent(nombre)}${w ? `?w=${w}` : ""}`;

/* ---------- Lectura ---------- */

/** Archivos de la marca por carpeta, con su URL (y miniatura en las imágenes). */
export function archivosApi(b: Brand) {
  return Object.fromEntries(
    CARPETAS.map((c) => [c, archivosDe(b.slug, c).map((n) => ({ nombre: n, url: archivo(b.slug, c, n), ...(c !== "fuentes" && !n.endsWith(".svg") ? { miniatura: archivo(b.slug, c, n, 480) } : {}) }))]),
  );
}

/** Una marca como la ve la API. Completa: su documento (voz, colores, pilares con id, redes), cuenta y archivos. */
export async function marcaApi(b: BrandConDueno, completo = true) {
  const p = await get<{ creador: string | null; responsable: string | null }>(
    "SELECT (SELECT nombre FROM usuarios WHERE id = ?) AS creador, (SELECT nombre FROM usuarios WHERE id = ?) AS responsable",
    b.creado_por_id ?? null,
    b.responsable_id ?? null,
  );
  const base = {
    id: b.id,
    slug: b.slug,
    nombre: b.nombre,
    descripcion: b.descripcion,
    sitio: b.sitio,
    creado_por: b.creado_por_id ? { id: b.creado_por_id, nombre: p?.creador ?? "" } : null,
    responsable: b.responsable_id ? { id: b.responsable_id, nombre: p?.responsable ?? "" } : null,
  };
  if (!completo) return base;
  const d = await leerDoc(b);
  const c = await conexionesDe(b.id);
  return {
    ...base,
    voz: d.voz,
    colores: d.colores,
    fuente_titulos: d.fuenteTitulos,
    fuente_texto: d.fuenteTexto,
    fotos_bn: d.fotosBn,
    diagramas_vivos: d.diagramasVivos,
    si: d.si,
    no: d.no,
    pilares: await all<{ id: number; nombre: string; descripcion: string }>("SELECT id, nombre, descripcion FROM pillars WHERE brand_id = ? ORDER BY id", b.id),
    redes: d.redes,
    cuenta: c.meta ? { id: c.meta.cuentaId, pagina: c.meta.pagina, instagram: c.meta.igUsuario, publicacion_automatica: c.meta.auto } : null,
    cuenta_linkedin: c.linkedin
      ? { id: c.linkedin.cuentaId, nombre: c.linkedin.nombre, tipo: c.linkedin.tipo, urn: c.linkedin.autor, vence_en: c.linkedin.venceEn, publicacion_automatica: c.linkedin.auto.linkedin }
      : null,
    archivos: archivosApi(b),
    exportar: `/api/v1/marcas/${b.slug}/exportar`,
  };
}

/** Marcas; con `responsable`, solo las que lleva esa persona. */
export async function listarMarcas(responsable?: number) {
  const filas = await all<BrandConDueno>(`SELECT * FROM brands${responsable ? " WHERE responsable_id = ?" : ""} ORDER BY id`, ...(responsable ? [responsable] : []));
  return Promise.all(filas.map((b) => marcaApi(b, false)));
}

/**
 * Lo que hay que hacer hoy en la marca (como la pantalla de Pendientes): lo que toca publicar, borradores por revisar,
 * fallidos, lo que se está generando y los días de la próxima semana sin post. Con `asignado`, solo lo de esa persona.
 */
export async function pendientesDe(b: Brand, asignado?: number) {
  const posts = (await postsDeMarca(b.id)).filter((p) => !asignado || p.asignado_id === asignado);
  const lista = (f: (p: (typeof posts)[number]) => boolean) => Promise.all(posts.filter(f).map((p) => postApi(p, false)));
  const auto = redesAuto(await conexionesDe(b.id));
  return {
    toca_publicar: await lista((p) => p.estado === "aprobado" && !!p.fecha && p.fecha <= hoy()),
    por_revisar: await lista((p) => p.estado === "borrador"),
    fallidos: await lista((p) => p.estado === "fallido"),
    generando: await lista((p) => p.estado === "generando"),
    dias_sin_post: await huecos(b.id, 7),
    topics_nuevos: (await get<{ c: number }>("SELECT COUNT(*) c FROM topics WHERE brand_id = ? AND estado = 'nuevo'", b.id))?.c ?? 0,
    publicacion_automatica: { facebook: auto.includes("facebook"), instagram: auto.includes("instagram"), linkedin: auto.includes("linkedin") },
    falta_claude: !(await getSecret("anthropic_api_key")),
  };
}

/* ---------- Crear, editar, eliminar ---------- */

/**
 * Marca nueva con el documento vacío. Queda creada por quien la pide y la lleva esa persona (o `responsable`);
 * si la crea un agente sin decir quién, queda sin responsable. Asignarle una cuenta pide permiso de publicar.
 */
export async function crearMarca(yo: Quien, d: { nombre: string; cuenta?: number | null; responsable?: number | null }): Promise<BrandConDueno> {
  const nombre = d.nombre.trim();
  if (!nombre) throw new ErrorServicio("Escribe el nombre de la marca.");
  if (!slugify(nombre)) throw new ErrorServicio("El nombre de la marca necesita letras o números.");
  if (await getBrand(slugify(nombre))) throw new ErrorServicio("Ya existe una marca con ese nombre.", 409);
  if (d.cuenta) {
    if (!yo.puedePublicar) throw new ErrorServicio(`${SIN_PUBLICAR} Asignar una cuenta de redes lo pide.`, 403);
    if (!(await listarCuentas()).some((c) => c.id === d.cuenta)) throw new ErrorServicio("Esa cuenta ya no existe.");
  }
  if (d.responsable !== undefined && d.responsable !== null && !(await esPersona(d.responsable))) throw new ErrorServicio("Solo se asigna a personas.");
  const responsable = d.responsable ?? (yo.id && (await esPersona(yo.id)) ? yo.id : null);
  const { slug } = await guardarDoc(docVacio(nombre));
  const b = (await getBrand(slug))!;
  await run("UPDATE brands SET creado_por_id = ?, responsable_id = ? WHERE id = ?", yo.id, responsable, b.id);
  if (d.cuenta) await asignarCuenta(b.id, d.cuenta);
  await auditar(yo, "marca_creada", slug);
  return (await getBrand(slug))!;
}

/** Cambios al documento de la marca (lo que no viene se queda). El slug no cambia aunque cambie el nombre. */
export async function editarMarca(yo: Quien, b: Brand, cambios: Partial<Omit<BrandDoc, "redes" | "fuentes" | "topics">>) {
  const actual = await leerDoc(b);
  const parsed = BrandDocSchema.safeParse({ ...actual, ...Object.fromEntries(Object.entries(cambios).filter(([, v]) => v !== undefined)) });
  if (!parsed.success) throw new ErrorServicio(parsed.error.issues[0].message);
  await guardarDoc(parsed.data, b.slug);
  await auditar(yo, "marca_guardada", b.slug);
}

export type CambioRed = { red: Red; activa?: boolean; idioma?: "es" | "en"; dias?: number[]; hora?: string; aprobacion?: boolean };

/**
 * Cadencia de las redes (lo que no viene se queda). Quitar la aprobación de una red hace que lo generado ahí se
 * apruebe solo: sin permiso de publicar, 403.
 */
export async function guardarRedes(yo: Quien, b: Brand, cambios: CambioRed[]) {
  const actual = await leerDoc(b);
  const previas = new Map((await redesDe(b.id)).map((r) => [r.red, r]));
  const redes = (Object.keys(REDES) as Red[])
    .filter((red) => previas.has(red) || cambios.some((c) => c.red === red))
    .map((red) => ({ ...(previas.get(red) ?? { red, activa: true, idioma: "es", dias: [], hora: "10:00", aprobacion: true }), ...Object.fromEntries(Object.entries(cambios.find((c) => c.red === red) ?? {}).filter(([, v]) => v !== undefined)) }));
  if (!yo.puedePublicar) {
    const sinAprobacion = redes.filter((r) => !r.aprobacion && previas.get(r.red as Red)?.aprobacion !== false).map((r) => REDES[r.red as Red]);
    if (sinAprobacion.length) throw new ErrorServicio(`${SIN_PUBLICAR} Quitar la aprobación en ${sinAprobacion.join(" y ")} haría que lo generado ahí se apruebe solo.`, 403);
  }
  const parsed = BrandDocSchema.safeParse({ ...actual, redes });
  if (!parsed.success) throw new ErrorServicio(parsed.error.issues[0].message);
  await guardarDoc(parsed.data, b.slug);
  await auditar(yo, "redes_guardadas", b.slug);
}

/** Quién lleva la marca: una persona o nadie. */
export async function asignarMarca(yo: Quien, b: Brand, usuarioId: number | null) {
  if (usuarioId !== null && !(await esPersona(usuarioId))) throw new ErrorServicio("Solo se asigna a personas.");
  await run("UPDATE brands SET responsable_id = ? WHERE id = ?", usuarioId, b.id);
  await auditar(yo, "marca_asignada", `${b.slug}:${usuarioId ?? "nadie"}`);
}

/** Elimina la marca con sus posts, topics y archivos. Las cuentas de redes siguen conectadas para las demás. */
export async function eliminarMarca(yo: Quien, b: Brand) {
  if (await get("SELECT 1 FROM tareas WHERE brand_id = ? AND estado = 'corriendo'", b.id)) throw new ErrorServicio("Claude está trabajando en esta marca. Espera a que termine para eliminarla.", 409);
  const ads = await all<{ id: number }>("SELECT id FROM ads WHERE brand_id = ?", b.id);
  await borrarMarca(b.slug);
  for (const a of ads) await borrarAd(a.id);
  await auditar(yo, "marca_eliminada", b.slug);
}

/** Importa un paquete .zip o un marca.md. Si la marca es nueva, queda creada por quien importa (y la lleva, si es persona). */
export async function importarMarcaDe(yo: Quien, datos: Buffer) {
  let r: Awaited<ReturnType<typeof importarMarca>>;
  try {
    r = await importarMarca(datos);
  } catch (e) {
    throw new ErrorServicio(e instanceof Error ? e.message : String(e));
  }
  if (r.nueva) await run("UPDATE brands SET creado_por_id = ?, responsable_id = ? WHERE slug = ?", yo.id, yo.id && (await esPersona(yo.id)) ? yo.id : null, r.slug);
  await auditar(yo, "marca_importada", r.slug);
  return r;
}

/* ---------- Archivos y referencias ---------- */

/**
 * Sube archivos a una carpeta de la marca. En logos, `como` fija el nombre (logo, logo-claro, isotipo).
 * Las referencias se guardan para que Claude las lea. Devuelve cuántos se guardaron y cuáles no.
 */
export async function subirArchivos(yo: Quien, b: Brand, carpeta: string, archivos: { nombre: string; datos: Buffer }[], como = ""): Promise<{ guardados: number; rechazados: string[]; nombres: string[] }> {
  const c = CARPETAS.find((x) => x === carpeta);
  const validos = archivos.filter((f) => f.datos.length > 0);
  if (!c || !validos.length) throw new ErrorServicio("Elige al menos un archivo.");
  let guardados = 0;
  const rechazados: string[] = [];
  const nombres: string[] = [];
  for (const f of validos) {
    if (c === "referencias") {
      if (await guardarRef(b.id, b.slug, f.nombre, f.datos)) guardados++;
      else rechazados.push(f.nombre);
      continue;
    }
    if (!extensionValida(c, f.nombre) || f.datos.length > 25_000_000) {
      rechazados.push(f.nombre);
      continue;
    }
    const dir = carpetaMarca(b.slug, c);
    let nombre = nombreSeguro(f.nombre);
    if (c === "logos" && ["logo", "logo-claro", "isotipo"].includes(como)) {
      // Un solo archivo por papel: se quita el anterior aunque tenga otra extensión.
      for (const x of fs.readdirSync(dir)) if (x.replace(/\.[a-z0-9]+$/i, "") === como) fs.rmSync(path.join(dir, x));
      nombre = como + nombre.slice(nombre.lastIndexOf("."));
    } else if (fs.existsSync(path.join(dir, nombre))) {
      // No pisar otra foto con el mismo nombre: se numera (foto-2.jpg, foto-3.jpg…).
      const punto = nombre.lastIndexOf(".");
      const base = punto > 0 ? nombre.slice(0, punto) : nombre;
      const ext = punto > 0 ? nombre.slice(punto) : "";
      let n = 2;
      while (fs.existsSync(path.join(dir, `${base}-${n}${ext}`))) n++;
      nombre = `${base}-${n}${ext}`;
    }
    fs.writeFileSync(path.join(dir, nombre), f.datos);
    nombres.push(nombre);
    guardados++;
  }
  if (guardados) await auditar(yo, "archivos_subidos", `${b.slug}/${c}: ${guardados}`);
  return { guardados, rechazados, nombres };
}

/** Quita un logo, foto o tipografía. Devuelve false si no existía. */
export async function borrarArchivo(yo: Quien, b: Brand, carpeta: string, nombre: string): Promise<boolean> {
  if (!["logos", "fotos", "fuentes"].includes(carpeta)) throw new ErrorServicio("Carpeta no válida: logos, fotos o fuentes (las referencias se quitan por id).");
  if (nombre.includes("/") || nombre.includes("\\") || nombre.startsWith(".")) throw new ErrorServicio("Nombre no válido.");
  const f = path.join(carpetaMarca(b.slug, carpeta as Carpeta), nombre);
  const habia = fs.existsSync(f);
  fs.rmSync(f, { force: true });
  if (habia) await auditar(yo, "archivo_quitado", `${b.slug}/${carpeta}/${nombre}`);
  return habia;
}

/** Referencias (screenshots de posts que gustan) y lo que Claude leyó de cada una. */
export async function listarReferencias(b: Brand) {
  return {
    leyendo: leyendoRefs(b.id),
    referencias: (await listarRefs(b.id)).map((r) => ({
      id: r.id, archivo: r.archivo, url: archivo(b.slug, "referencias", r.archivo), miniatura: archivo(b.slug, "referencias", r.archivo, 480),
      leida: !!r.analizado, red: r.red, tema: r.tema, tipo: r.tipo, tono: r.tono, estructura: r.estructura, texto: r.texto, error: r.error,
    })),
  };
}

/** Claude lee en segundo plano las referencias que faltan. Devuelve cuántas. */
export async function leerReferencias(yo: Quien, b: Brand): Promise<number> {
  const n = await analizarPendientes(b.id, b.slug);
  if (n) await auditar(yo, "referencias_leidas", `${b.slug}: ${n}`);
  return n;
}

export async function quitarReferencia(yo: Quien, b: Brand, id: number) {
  if (!(await get("SELECT 1 FROM refs WHERE id = ? AND brand_id = ?", id, b.id))) throw new ErrorServicio("Referencia no encontrada.", 404);
  await borrarRef(b.id, b.slug, id);
  await auditar(yo, "referencia_quitada", `${b.slug}:${id}`);
}
