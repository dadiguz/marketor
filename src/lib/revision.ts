import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { run } from "./db";
import { carpetaPost } from "./paths";
import { errorLegible, extract, type Imagen } from "./llm";
import { leerDoc, type Brand, type Red } from "./marca";
import { CON_FOTO, disenoDe, grafoDe, LaminaSchema, MAX_LAMINAS, TIPOS_LAMINA, type Diseno, type Lamina, type TipoLamina } from "./plantillas";
import { getPost, renderizar } from "./posts";
import { refsPara } from "./referencias";
import { ponerFotos } from "./stock";
import { avance, tramo } from "./avance";
import { CRITERIOS, golDe, GUIA, GUIA_LAMINAS } from "./guias";

/**
 * Revisión de calidad de un post ya generado. Tres pasos:
 * 1. Medición: Chrome dice en qué láminas el texto no cabe (medidas.json).
 * 2. Revisión visual: Claude mira las imágenes finales, como las vería quien publica, y califica.
 * 3. Propuestas: Claude entrega cambios concretos (diseño, texto del post, fotos, estructura) que una
 *    persona aplica con un botón, uno por uno o todos.
 * Al generar un post, las propuestas necesarias y recomendadas se aplican solas (hasta dos rondas) y se
 * revisa de nuevo: la persona recibe el post ya corregido. La revisión nunca aprueba ni publica nada.
 */
export type Observacion = { lamina: number; gravedad: "menor" | "grave"; texto: string };

export const AREAS = { diseno: "Diseño", copy: "Texto", foto: "Foto", estructura: "Estructura" } as const;
export const PRIORIDADES = { necesaria: "Necesaria", recomendada: "Recomendada", opcional: "Opcional" } as const;

/** Lo que cambia. Un campo ausente no se toca. */
export type Datos = { tipo?: TipoLamina; fondo?: Lamina["fondo"]; titulo?: string; texto?: string; puntos?: string[]; foto?: "buscar" | "quitar"; busqueda?: string; copy?: string; forma?: Lamina["forma"]; nodos?: Lamina["nodos"]; flechas?: Lamina["flechas"] };
export type Propuesta = {
  id: string;
  area: keyof typeof AREAS;
  accion: "cambiar_lamina" | "agregar_lamina" | "quitar_lamina" | "texto_post";
  /** Lámina a cambiar o quitar (desde 1). En agregar_lamina: después de cuál se inserta (0 = al inicio). */
  lamina: number;
  prioridad: keyof typeof PRIORIDADES;
  cambio: string;
  motivo: string;
  datos: Datos;
  estado: "pendiente" | "aplicada" | "descartada";
};
export type Revision = {
  calificacion: number;
  resumen: string;
  observaciones: Observacion[];
  propuestas?: Propuesta[];
  corregidas: number;
  fecha: string;
  /** Se aplicaron propuestas después de calificar: la calificación es de la versión anterior. */
  desactualizada?: boolean;
  error?: string;
};

export function revisionDe(json: string | null): Revision | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as Revision;
  } catch {
    return null;
  }
}

const VACIO = "(vacío)";

const Dictamen = z.object({
  calificacion: z.number().describe("Del 1 al 10: qué tan listo está el post para publicarse tal cual"),
  resumen: z.string().describe("Una o dos frases con el veredicto: qué funciona y qué es lo más importante por mejorar"),
  laminas: z.array(
    z.object({
      lamina: z.number().describe("Número de lámina, empezando en 1"),
      gravedad: z.enum(["ninguna", "menor", "grave"]),
      problemas: z.array(z.string()).describe("Problemas concretos de esta lámina, cada uno en una frase corta. Vacío si está bien."),
    }),
  ),
  texto_del_post: z.array(z.string()).describe("Problemas del texto que acompaña a la imagen (erratas, afirmaciones no permitidas, enlaces, tono fuera de la voz de la marca, no coincide con las láminas). Vacío si está bien."),
  propuestas: z
    .array(
      z.object({
        area: z.enum(["diseno", "copy", "foto", "estructura"]).describe("diseno: tipo de lámina o fondo. copy: palabras (de una lámina o del texto del post). foto: cambiar, poner o quitar la foto. estructura: agregar o quitar una lámina."),
        accion: z.enum(["cambiar_lamina", "agregar_lamina", "quitar_lamina", "texto_post"]),
        lamina: z.number().describe("cambiar_lamina y quitar_lamina: el número de la lámina. agregar_lamina: después de qué lámina va la nueva (0 = al inicio). texto_post: 0."),
        prioridad: z.enum(["necesaria", "recomendada", "opcional"]).describe("necesaria: sin esto no debería publicarse. recomendada: lo mejora claramente. opcional: detalle fino."),
        cambio: z.string().describe("Qué cambia, en una frase corta y concreta, como una instrucción: 'Acortar el título a una línea'."),
        motivo: z.string().describe("Por qué mejora el post, en una frase."),
        tipo: z.enum(["igual", "portada", "puntos", "numerada", "tarjeta", "lista", "comparacion", "frase"]).describe("Nuevo tipo de lámina, o 'igual'. En agregar_lamina es el tipo de la nueva."),
        fondo: z.enum(["igual", "oscuro", "claro", "acento"]).describe("Nuevo fondo, o 'igual'. En agregar_lamina es el de la nueva."),
        titulo: z.string().describe(`Nuevo título completo (con *asteriscos* en 1 a 3 palabras clave). Vacío si no cambia; '${VACIO}' para dejarlo sin título.`),
        texto: z.string().describe(`Nuevo texto de apoyo completo. Vacío si no cambia; '${VACIO}' para quitarlo.`),
        puntos: z.array(z.string()).describe(`Nueva lista completa de puntos. Vacía si no cambia; ['${VACIO}'] para quitar todos.`),
        foto: z.enum(["igual", "buscar", "quitar"]).describe("buscar: poner otra foto de banco con 'busqueda'. quitar: dejar la lámina sin foto."),
        busqueda: z.string().describe("Con foto 'buscar': 2 o 3 palabras comunes EN INGLÉS. Vacío en otro caso."),
        copy: z.string().describe("Solo en texto_post: el texto del post completo ya corregido, listo para publicar. Vacío en otro caso."),
      }),
    )
    .describe("Cambios concretos y aplicables, del más importante al menos. Entre 0 y 8."),
});
type Dictamen = z.infer<typeof Dictamen>;

async function imagenes(postId: number, n: number): Promise<Imagen[]> {
  const out: Imagen[] = [];
  for (let i = 1; i <= n; i++) {
    const f = path.join(carpetaPost(postId), `${i}.jpg`);
    if (fs.existsSync(f)) out.push({ tipo: "image/jpeg", base64: (await sharp(f).resize({ width: 864 }).jpeg({ quality: 82 }).toBuffer()).toString("base64") });
  }
  return out;
}

function desbordes(postId: number): number[] {
  try {
    return (JSON.parse(fs.readFileSync(path.join(carpetaPost(postId), "medidas.json"), "utf8")) as { desbordes: number[] }).desbordes;
  } catch {
    return [];
  }
}

async function dictaminar(b: Brand, postId: number, red: Red, d: Diseno, copy: string, gol = false) {
  const doc = await leerDoc(b);
  const fuera = desbordes(postId);
  const refs = await refsPara(b.id,red,4);
  const imgs = await imagenes(postId, d.laminas.length);
  if (!imgs.length) throw new Error("El post no tiene imágenes que revisar.");
  return await extract({
    tier: "medio",
    paso: "revisar_post",
    maxTokens: 10000,
    schema: Dictamen,
    imagenes: imgs,
    system: [
      `Eres quien dirige el contenido de las redes de ${doc.nombre}: revisas cada publicación antes de que salga y dices exactamente qué cambiarle. Eres exigente y concreto: señalas problemas reales que el público notaría y mejoras que de verdad suben el nivel, no gustos personales.`,
      doc.descripcion && `Sobre la marca: ${doc.descripcion}`,
      doc.voz && `Voz de la marca: ${doc.voz}`,
      doc.no.length ? `La marca nunca debe afirmar:\n${doc.no.map((x) => `- ${x}`).join("\n")}` : "",
      "Primero califica. Revisa cada lámina, en este orden de importancia:",
      "1. Legibilidad: texto cortado, encimado, fuera de la lámina o con poco contraste contra el fondo o la foto.",
      "2. Marca: el logo se ve completo y se distingue del fondo.",
      "3. Texto: erratas, frases a medias, mayúsculas raras, texto en otro idioma, demasiado texto para leerse en dos segundos, títulos sin gancho.",
      "4. Foto: que tenga que ver con lo que dice la lámina y no distraiga ni contradiga el mensaje (por ejemplo, palabras legibles dentro de la foto que no vienen al caso).",
      "5. Diseño: que el tipo de lámina sea el adecuado para su contenido, que los fondos alternen y den ritmo, que no haya láminas vacías ni saturadas.",
      "6. Conjunto: que el carrusel se entienda de corrido, sin láminas repetidas ni saltos, que cierre, y que el texto del post diga lo mismo que las láminas (mismos pasos, mismas cifras).",
      "'grave' es lo que impediría publicar (texto cortado, logo ilegible, errata, foto fuera de lugar). 'menor' es mejorable pero publicable.",
      "Después entrega propuestas: cada problema que señales debe tener su propuesta si se arregla con un cambio de los que puedes hacer, y puedes proponer mejoras aunque no haya un problema. Reglas de las propuestas:",
      "- Una propuesta por lámina como máximo en cambiar_lamina: junta ahí todo lo que le cambiarías a esa lámina.",
      "- Una sola propuesta texto_post como máximo, con el texto completo ya corregido. Respeta la extensión y el formato de la red. No inventes datos, cifras ni clientes, y no pongas enlaces.",
      "- Entrega los valores nuevos completos y listos para usarse, no descripciones ('más corto'). Lo que no cambia va vacío o 'igual'.",
      "- Solo puedes cambiar lo que permite la plantilla: tipo de lámina, fondo, título, texto, puntos, foto de banco, agregar o quitar láminas, y el texto del post. No propongas tipografías, tamaños, posiciones ni colores sueltos.",
      "- Si la foto es de la marca, no propongas cambiarla salvo que se vea mal o no venga al caso.",
      "- No propongas por proponer: si el post está bien, entrega pocas o ninguna.",
      GUIA_LAMINAS,
      `${CRITERIOS}\nUn post que cumple estos criterios no necesita propuestas sobre ellos. 'necesaria' es solo para lo que los incumple de forma clara o impediría publicar; no marques como necesario quitar el nombre de la empresa protagonista de una noticia.`,
      gol ? `${golDe(doc.nombre)}\nEsa mención de la marca va a propósito: no propongas quitarla. Si falta, o si suena a anuncio o promete resultados, propón el texto corregido.` : "",
      "Responde en español.",
    ].filter(Boolean).join("\n"),
    prompt: [
      `Estas son las ${imgs.length} láminas del post, en orden.`,
      `Red: ${GUIA[red]}`,
      fuera.length ? `La medición automática detectó texto que no cabe en las láminas: ${fuera.join(", ")}. Confírmalo en la imagen y, si es así, propón un texto más corto como 'necesaria'.` : "La medición automática no detectó texto desbordado.",
      `Contenido de cada lámina:\n${d.laminas.map((l, i) => `${i + 1}. [${l.tipo}, fondo ${l.fondo}] título: ${l.titulo || "—"} | texto: ${l.texto || "—"} | puntos: ${l.puntos.join(" / ") || "—"} | foto: ${l.foto ? (l.foto.startsWith("stock:") ? `de banco, búsqueda "${l.busqueda}"` : "de la marca") : "sin foto"}`).join("\n")}`,
      `Texto que acompaña al post (${copy.length} caracteres):\n"""\n${copy}\n"""`,
      refs.length ? `Referencias de estilo de la marca (posts que le gustan; úsalas para juzgar tono y estructura):\n${refs.map((r, i) => `${i + 1}. [${r.red}] ${r.tipo}. Tono: ${r.tono}. Estructura: ${r.estructura}`).join("\n")}` : "",
    ].filter(Boolean).join("\n\n"),
  });
}

const aObservaciones = (x: Dictamen): Observacion[] => [
  ...x.laminas.filter((l) => l.gravedad !== "ninguna").flatMap((l) => l.problemas.map((texto) => ({ lamina: l.lamina, gravedad: l.gravedad as "menor" | "grave", texto }))),
  ...x.texto_del_post.map((texto) => ({ lamina: 0, gravedad: "menor" as const, texto })),
];

const ORDEN = { necesaria: 0, recomendada: 1, opcional: 2 } as const;

/** Pasa lo que entregó Claude a propuestas guardables: sin campos vacíos y sin las que no cambian nada. */
function aPropuestas(x: Dictamen, d: Diseno, copy: string): Propuesta[] {
  const out: Propuesta[] = [];
  const valor = (s: string) => (s.trim() === VACIO ? "" : s.trim());
  for (const p of x.propuestas) {
    const datos: Datos = {};
    const n = Math.round(p.lamina);
    if (p.accion === "texto_post") {
      if (!p.copy.trim() || p.copy.trim() === copy.trim()) continue;
      datos.copy = p.copy.trim();
    } else if (p.accion === "quitar_lamina") {
      if (!d.laminas[n - 1] || d.laminas.length <= 1) continue;
    } else {
      const actual = p.accion === "cambiar_lamina" ? d.laminas[n - 1] : undefined;
      if (p.accion === "cambiar_lamina" && !actual) continue;
      if (p.accion === "agregar_lamina" && (n < 0 || n > d.laminas.length || d.laminas.length >= MAX_LAMINAS)) continue;
      if (p.tipo !== "igual" && p.tipo !== actual?.tipo) datos.tipo = p.tipo;
      if (p.fondo !== "igual" && p.fondo !== actual?.fondo) datos.fondo = p.fondo;
      if (p.titulo.trim() && valor(p.titulo) !== (actual?.titulo ?? "")) datos.titulo = valor(p.titulo).slice(0, 180);
      if (p.texto.trim() && valor(p.texto) !== (actual?.texto ?? "")) datos.texto = valor(p.texto).slice(0, 420);
      const puntos = p.puntos.map((s) => s.trim()).filter(Boolean);
      if (puntos.length) {
        const nuevos = puntos[0] === VACIO ? [] : puntos.slice(0, 7).map((s) => s.slice(0, 170));
        if (JSON.stringify(nuevos) !== JSON.stringify(actual?.puntos ?? [])) datos.puntos = nuevos;
      }
      const tipoFinal = datos.tipo ?? actual?.tipo ?? "puntos";
      if (p.foto === "quitar" && actual?.foto) datos.foto = "quitar";
      if (p.foto === "buscar" && p.busqueda.trim() && CON_FOTO.includes(tipoFinal)) {
        datos.foto = "buscar";
        datos.busqueda = p.busqueda.trim().slice(0, 80);
      }
      if (!Object.keys(datos).length) continue;
      if (p.accion === "agregar_lamina" && !datos.titulo && !datos.puntos?.length) continue;
    }
    out.push({ id: "", area: p.area, accion: p.accion, lamina: p.accion === "texto_post" ? 0 : n, prioridad: p.prioridad, cambio: p.cambio.trim(), motivo: p.motivo.trim(), datos, estado: "pendiente" });
  }
  // Una sola propuesta para el texto del post y una por lámina: aplicar dos sobre lo mismo se pisaría.
  const vistas = new Set<string>();
  return out
    .filter((p) => {
      const k = p.accion === "texto_post" ? "copy" : p.accion === "agregar_lamina" ? "" : `l${p.lamina}`;
      if (k && vistas.has(k)) return false;
      if (k) vistas.add(k);
      return true;
    })
    .sort((a, b) => ORDEN[a.prioridad] - ORDEN[b.prioridad])
    .slice(0, 8)
    .map((p, i) => ({ ...p, id: `p${i + 1}` }));
}

const esDeMarca = (l: Lamina) => !!l.foto && l.foto !== "buscar" && !l.foto.startsWith("stock:");

/** Lámina con los datos de una propuesta encima. */
function conDatos(l: Lamina, x: Datos, auto: boolean): Lamina {
  const n: Lamina = { ...l, puntos: [...l.puntos] };
  if (x.tipo) n.tipo = x.tipo;
  if (x.fondo) n.fondo = x.fondo;
  if (x.titulo !== undefined) n.titulo = x.titulo;
  if (x.texto !== undefined) n.texto = x.texto;
  if (x.puntos) n.puntos = x.puntos;
  if (x.forma) n.forma = x.forma;
  if (x.nodos) n.nodos = x.nodos;
  if (x.flechas) n.flechas = x.flechas;
  if (x.foto === "quitar") n.foto = "";
  // Sola, la revisión solo cambia fotos de banco; las de la marca las eligió alguien o son del equipo.
  if (x.foto === "buscar" && x.busqueda && !(auto && esDeMarca(l))) {
    n.foto = "buscar";
    n.busqueda = x.busqueda;
  }
  if (!CON_FOTO.includes(n.tipo)) {
    n.foto = "";
    n.busqueda = "";
  }
  // Un diagrama necesita al menos tres elementos; con menos se queda como lámina de puntos.
  if (n.tipo !== "diagrama" || n.forma !== "sistema") [n.nodos, n.flechas] = [[], []];
  if (n.tipo === "diagrama" && (n.forma === "sistema" ? n.nodos.length < 3 : n.puntos.length < 3 && !n.svg)) n.tipo = "puntos";
  if (n.tipo === "diagrama" && n.puntos.length) n.svg = "";
  return LaminaSchema.parse(n);
}

/**
 * Aplica propuestas, en orden, sobre el diseño y el texto. Al agregar o quitar una lámina recorre los
 * números de las propuestas que siguen pendientes, y descarta las que apuntaban a la lámina quitada.
 */
function aplicar(d: Diseno, copy: string, todas: Propuesta[], ids: Set<string>, auto = false) {
  const laminas = d.laminas.map((l) => ({ ...l }));
  let aplicadas = 0;
  let cambioDiseno = false;
  for (const p of todas) {
    if (!ids.has(p.id) || p.estado !== "pendiente") continue;
    const otras = todas.filter((o) => o !== p && o.estado === "pendiente" && o.accion !== "texto_post");
    if (p.accion === "texto_post") {
      if (!p.datos.copy) continue;
      copy = p.datos.copy;
    } else if (p.accion === "cambiar_lamina") {
      const l = laminas[p.lamina - 1];
      if (!l) continue;
      laminas[p.lamina - 1] = conDatos(l, p.datos, auto);
      cambioDiseno = true;
    } else if (p.accion === "quitar_lamina") {
      if (!laminas[p.lamina - 1] || laminas.length <= 1) continue;
      laminas.splice(p.lamina - 1, 1);
      for (const o of otras) {
        if (o.accion !== "agregar_lamina" && o.lamina === p.lamina) o.estado = "descartada";
        else if (o.lamina > p.lamina || (o.accion === "agregar_lamina" && o.lamina === p.lamina)) o.lamina--;
      }
      cambioDiseno = true;
    } else {
      if (laminas.length >= MAX_LAMINAS || p.lamina < 0 || p.lamina > laminas.length) continue;
      laminas.splice(p.lamina, 0, conDatos(LaminaSchema.parse({ tipo: "puntos" }), p.datos, false));
      for (const o of otras) if (o.lamina > p.lamina) o.lamina++;
      cambioDiseno = true;
    }
    p.estado = "aplicada";
    aplicadas++;
  }
  return { diseno: { ...d, laminas }, copy, aplicadas, cambioDiseno };
}

/** Revisa un post. Con `corregir`, aplica solo lo necesario y lo recomendado, y vuelve a revisar. */
export async function revisar(b: Brand, postId: number, corregir = true): Promise<Revision> {
  const p = await getPost(postId);
  if (!p) throw new Error("Post no encontrado.");
  let d = disenoDe(p.diseno_json);
  let corregidas = 0;
  try {
    let copy = p.copy;
    await avance("Claude revisa las láminas y el texto");
    let x = await dictaminar(b, postId, p.red, d, copy, !!p.gol);
    if (corregir) {
      // Dos rondas: primero todo lo necesario y lo recomendado; después, solo lo que siga siendo necesario.
      // Así el post llega a la persona ya corregido y las propuestas que ve son detalles opcionales.
      for (const [ronda, prioridades] of [["necesaria", "recomendada"], ["necesaria"]].entries()) {
        const props = aPropuestas(x, d, copy);
        const r = aplicar(d, copy, props, new Set(props.filter((y) => prioridades.includes(y.prioridad)).map((y) => y.id)), true);
        const cambioDiseno = JSON.stringify(r.diseno) !== JSON.stringify(d);
        if (!r.aplicadas || (!cambioDiseno && r.copy === copy)) break;
        corregidas += r.aplicadas;
        copy = r.copy;
        const [desde, hasta] = ronda === 0 ? [30, 60] : [70, 90];
        await avance(`Aplicando ${r.aplicadas} corrección(es)`, 0);
        if (cambioDiseno) {
          const con = r.diseno;
          d = (await tramo(desde, desde + 10, () => ponerFotos(con, postId + 7 + corregidas))).diseno;
          await run("UPDATE posts SET diseno_json = ?, copy = ?, actualizado_en = datetime('now') WHERE id = ?", JSON.stringify(d), copy, postId);
          const listo = d;
          await tramo(desde + 10, hasta, () => renderizar(postId, b, listo));
        } else {
          await run("UPDATE posts SET copy = ?, actualizado_en = datetime('now') WHERE id = ?", copy, postId);
        }
        await avance("Claude revisa de nuevo con las correcciones");
        x = await dictaminar(b, postId, p.red, d, copy, !!p.gol);
      }
    }
    const r: Revision = {
      calificacion: Math.max(1, Math.min(10, Math.round(x.calificacion))),
      resumen: x.resumen,
      observaciones: aObservaciones(x),
      propuestas: aPropuestas(x, d, copy),
      corregidas,
      fecha: new Date().toISOString(),
    };
    await run("UPDATE posts SET revision_json = ? WHERE id = ?", JSON.stringify(r), postId);
    return r;
  } catch (e) {
    const r: Revision = { calificacion: 0, resumen: "", observaciones: [], corregidas, fecha: new Date().toISOString(), error: errorLegible(e) };
    await run("UPDATE posts SET revision_json = ? WHERE id = ?", JSON.stringify(r), postId);
    return r;
  }
}

/** Aplica al post las propuestas elegidas (o todas las pendientes) y vuelve a generar la imagen si cambió. */
export async function aplicarPropuestas(b: Brand, postId: number, ids: string[] | "todas"): Promise<{ aplicadas: number; sinFoto: number }> {
  const p = await getPost(postId);
  const rev = revisionDe(p?.revision_json ?? null);
  if (!p || !rev?.propuestas) throw new Error("Este post no tiene propuestas.");
  const elegidas = new Set(ids === "todas" ? rev.propuestas.map((x) => x.id) : ids);
  const antes = disenoDe(p.diseno_json);
  const r = aplicar(antes, p.copy, rev.propuestas, elegidas);
  if (!r.aplicadas) return { aplicadas: 0, sinFoto: 0 };
  let sinFoto = 0;
  if (r.cambioDiseno) {
    const f = await ponerFotos(r.diseno, postId + Date.now() % 1000);
    sinFoto = f.sinFoto;
    await run("UPDATE posts SET diseno_json = ?, copy = ?, actualizado_en = datetime('now') WHERE id = ?", JSON.stringify(f.diseno), r.copy, postId);
    await renderizar(postId, b, f.diseno);
  } else {
    await run("UPDATE posts SET copy = ?, actualizado_en = datetime('now') WHERE id = ?", r.copy, postId);
  }
  await run("UPDATE posts SET revision_json = ? WHERE id = ?", JSON.stringify({ ...rev, desactualizada: true } satisfies Revision), postId);
  return { aplicadas: r.aplicadas, sinFoto };
}

export async function descartarPropuesta(postId: number, id: string) {
  const p = await getPost(postId);
  const rev = revisionDe(p?.revision_json ?? null);
  const x = rev?.propuestas?.find((y) => y.id === id && y.estado === "pendiente");
  if (!rev || !x) return false;
  x.estado = "descartada";
  await run("UPDATE posts SET revision_json = ? WHERE id = ?", JSON.stringify(rev), postId);
  return true;
}

/** Antes y después de cada campo que toca una propuesta, para mostrarlo en pantalla. */
export function cambiosDe(p: Propuesta, d: Diseno, copy: string): { campo: string; antes: string; despues: string }[] {
  if (p.accion === "texto_post") return [{ campo: "Texto del post", antes: copy, despues: p.datos.copy ?? "" }];
  const l = p.accion === "agregar_lamina" ? undefined : d.laminas[p.lamina - 1];
  if (p.accion === "quitar_lamina") return l ? [{ campo: "Lámina", antes: `${TIPOS_LAMINA[l.tipo].split(":")[0]}: ${l.titulo}`, despues: "Se quita" }] : [];
  const x = p.datos;
  const out: { campo: string; antes: string; despues: string }[] = [];
  const tipo = (t: TipoLamina) => TIPOS_LAMINA[t].split(":")[0];
  if (x.tipo) out.push({ campo: "Tipo de lámina", antes: l ? tipo(l.tipo) : "", despues: tipo(x.tipo) });
  if (x.fondo) out.push({ campo: "Fondo", antes: l?.fondo ?? "", despues: x.fondo });
  if (x.titulo !== undefined) out.push({ campo: "Título", antes: l?.titulo ?? "", despues: x.titulo || "(sin título)" });
  if (x.texto !== undefined) out.push({ campo: "Texto", antes: l?.texto ?? "", despues: x.texto || "(sin texto)" });
  if (x.puntos) out.push({ campo: "Puntos", antes: l?.puntos.join("\n") ?? "", despues: x.puntos.join("\n") || "(sin puntos)" });
  if (x.foto === "quitar") out.push({ campo: "Foto", antes: "Con foto", despues: "Sin foto" });
  if (x.foto === "buscar") out.push({ campo: "Foto", antes: l?.foto ? (l.busqueda ? `Búsqueda: ${l.busqueda}` : "Foto de la marca") : "Sin foto", despues: `Buscar: ${x.busqueda}` });
  return out;
}

const LaminaNueva = z.object({
  tipo: z.enum(["portada", "puntos", "numerada", "tarjeta", "lista", "comparacion", "frase", "diagrama"]),
  fondo: z.enum(["oscuro", "claro", "acento"]),
  forma: z.enum(["ciclo", "flujo", "capas", "sistema"]).describe("Solo cuenta en 'diagrama'; en los demás tipos pon 'flujo'."),
  nodos: z.array(z.object({ texto: z.string(), col: z.number(), fila: z.number(), color: z.enum(["amarillo", "azul", "verde", "rosa", "naranja", "morado", "blanco"]) })).describe("Solo en 'diagrama' con forma 'sistema'. Vacío en lo demás."),
  flechas: z.array(z.object({ de: z.number(), a: z.number(), texto: z.string() })).describe("Solo en 'diagrama' con forma 'sistema'. Vacío en lo demás."),
  titulo: z.string().describe("Título, máx. 90 caracteres, con 1 a 3 palabras clave entre *asteriscos*."),
  texto: z.string().describe("Texto de apoyo, máx. 200 caracteres; puede ir vacío. En 'frase' es el llamado. En 'comparacion': 'Título A | Título B'."),
  puntos: z.array(z.string()).describe("De 0 a 5 puntos de máx. 80 caracteres. En 'comparacion' cada punto es 'izquierda | derecha'."),
  foto: z.enum(["igual", "buscar", "quitar"]).describe("igual: conservar la foto actual. buscar: otra foto de banco con 'busqueda'. quitar: sin foto."),
  busqueda: z.string().describe("Con foto 'buscar': 2 o 3 palabras comunes EN INGLÉS. Vacío en otro caso."),
  que_cambio: z.string().describe("Una frase que le dice a quien pidió la corrección qué cambiaste."),
});

/**
 * Rehace una sola lámina con el comentario de una persona ("no me gustó, haz otra", "más corto",
 * "otra foto"). Las demás láminas y el texto del post no se tocan.
 */
export async function corregirLamina(b: Brand, postId: number, n: number, comentario: string): Promise<{ queCambio: string; sinFoto: number }> {
  const p = await getPost(postId);
  if (!p) throw new Error("Post no encontrado.");
  const d = disenoDe(p.diseno_json);
  const l = d.laminas[n - 1];
  if (!l) throw new Error("Esa lámina ya no existe.");
  const doc = await leerDoc(b);
  await avance(`Claude rehace la lámina ${n} con tu comentario`);
  const f = path.join(carpetaPost(postId), `${n}.jpg`);
  const img: Imagen[] = fs.existsSync(f) ? [{ tipo: "image/jpeg", base64: (await sharp(f).resize({ width: 864 }).jpeg({ quality: 82 }).toBuffer()).toString("base64") }] : [];
  const linea = (x: Lamina) => `[${x.tipo}, fondo ${x.fondo}] título: ${x.titulo || "—"} | texto: ${x.texto || "—"} | puntos: ${x.puntos.join(" / ") || "—"} ${x.tipo === "diagrama" ? ` | forma: ${x.forma}${x.nodos.length ? ` | nodos: ${JSON.stringify(x.nodos)} | flechas: ${JSON.stringify(x.flechas)}` : ""}` : ""} | foto: ${x.foto ? (x.foto.startsWith("stock:") ? `de banco, búsqueda "${x.busqueda}"` : "de la marca") : "sin foto"}`;
  const x = await extract({
    tier: "alto",
    paso: "corregir_lamina",
    maxTokens: 3000,
    schema: LaminaNueva,
    imagenes: img,
    system: [
      `Eres quien diseña y redacta las publicaciones de ${doc.nombre}. Una persona del equipo vio una lámina de un carrusel y pide corregirla. Entrega esa lámina ya corregida.`,
      doc.voz && `Voz de la marca: ${doc.voz}`,
      doc.no.length ? `La marca nunca debe afirmar:\n${doc.no.map((y) => `- ${y}`).join("\n")}` : "",
      "Reglas:",
      "- Haz lo que pide el comentario. Si pide algo puntual (otra foto, más corto, otro fondo), cambia solo eso y deja lo demás igual.",
      "- Si dice que no le gustó o pide otra, rehazla de verdad: otro tipo de lámina, otro título y otra foto, conservando la información y el lugar que ocupa en el carrusel.",
      "- La lámina tiene que seguir encajando con la anterior y la siguiente. No repitas el tipo de las dos vecinas si puedes evitarlo.",
      "- No inventes datos, cifras ni clientes. Sin enlaces.",
      "- Si piden un diagrama, un esquema o un dibujo, usa el tipo 'diagrama' con la 'forma' que mejor explique la idea.",
      "- Solo puedes cambiar lo que permite la plantilla: tipo, fondo, título, texto, puntos, foto y, en un diagrama, su forma. Si piden algo que no se puede (tipografía, tamaños, posición), acércate con lo que sí hay y dilo en 'que_cambio'.",
      GUIA_LAMINAS,
      "Responde en español.",
    ].filter(Boolean).join("\n"),
    prompt: [
      img.length ? `La imagen es la lámina ${n} como se ve hoy.` : "",
      `Carrusel completo (${d.laminas.length} láminas):\n${d.laminas.map((y, i) => `${i + 1}. ${linea(y)}${i === n - 1 ? "   ← ESTA ES LA QUE SE CORRIGE" : ""}`).join("\n")}`,
      `Texto que acompaña al post:\n"""\n${p.copy}\n"""`,
      `Comentario de la persona sobre la lámina ${n}:\n"""\n${comentario}\n"""`,
    ].filter(Boolean).join("\n\n"),
  });
  const puntos = x.puntos.map((s) => s.trim()).filter(Boolean).slice(0, 7).map((s) => s.slice(0, 170));
  const nueva = conDatos(l, { ...(x.tipo === "diagrama" && x.forma === "sistema" ? grafoDe(x) : {}), forma: x.tipo === "diagrama" ? x.forma : undefined, tipo: x.tipo, fondo: x.fondo, titulo: x.titulo.trim().slice(0, 180), texto: x.texto.trim().slice(0, 420), puntos, foto: x.foto === "igual" ? undefined : x.foto === "buscar" && !x.busqueda.trim() ? undefined : x.foto, busqueda: x.busqueda.trim().slice(0, 80) || undefined }, false);
  const laminas = d.laminas.map((y, i) => (i === n - 1 ? nueva : y));
  const r = await tramo(50, 65, () => ponerFotos({ ...d, laminas }, postId + (Date.now() % 1000)));
  // La revisión anterior y sus propuestas ya no corresponden a esta imagen.
  await run("UPDATE posts SET diseno_json = ?, revision_json = NULL, actualizado_en = datetime('now') WHERE id = ?", JSON.stringify(r.diseno), postId);
  await tramo(65, 100, () => renderizar(postId, b, r.diseno));
  return { queCambio: x.que_cambio.trim(), sinFoto: r.sinFoto };
}

const TextoNuevo = z.object({ copy: z.string().describe("El texto del post completo, listo para publicar"), que_cambio: z.string().describe("Una frase que dice qué cambiaste") });

/** Pone o quita el "gol" en un post que ya existe: reescribe solo el texto que acompaña a la imagen. */
export async function cambiarGol(b: Brand, postId: number, gol: boolean): Promise<string> {
  const p = await getPost(postId);
  if (!p) throw new Error("Post no encontrado.");
  const doc = await leerDoc(b);
  await avance(gol ? "Claude reescribe el cierre para mencionar a la marca" : "Claude quita la mención a la marca");
  const x = await extract({
    tier: "alto",
    paso: "meter_gol",
    maxTokens: 3000,
    schema: TextoNuevo,
    system: [
      `Editas el texto de una publicación de ${doc.nombre} para ${GUIA[p.red]}`,
      doc.descripcion && `Sobre la marca: ${doc.descripcion}`,
      doc.voz && `Voz: ${doc.voz}`,
      doc.si.length ? `Lo que la marca sí puede afirmar de sí misma:\n${doc.si.map((y) => `- ${y}`).join("\n")}` : "",
      doc.no.length ? `Lo que nunca debe afirmar:\n${doc.no.map((y) => `- ${y}`).join("\n")}` : "",
      gol
        ? golDe(doc.nombre)
        : `Quita del texto la parte que habla de ${doc.nombre} y de lo que hace: el post debe aportar al tema sin mencionar a la marca. Si al quitarla queda un hueco, une los párrafos.`,
      "Cambia lo menos posible: conserva el resto del texto, su orden, su pregunta de cierre y sus hashtags. Sin enlaces. Responde en el idioma del texto.",
    ].filter(Boolean).join("\n"),
    prompt: `Texto actual:\n"""\n${p.copy}\n"""`,
  });
  const copy = x.copy.trim();
  if (!copy) throw new Error("Claude no devolvió el texto.");
  // La revisión anterior ya no corresponde a este texto.
  await run("UPDATE posts SET copy = ?, gol = ?, revision_json = NULL, actualizado_en = datetime('now') WHERE id = ?", copy, gol ? 1 : 0, postId);
  return x.que_cambio.trim();
}
