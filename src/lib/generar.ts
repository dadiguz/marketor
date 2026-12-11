import { z } from "zod";
import { all, get, run, insert } from "./db";
import { errorLegible, extract } from "./llm";
import { leerArticulo } from "./fuentes";
import { refsPara } from "./referencias";
import { archivosDe, IDIOMAS, leerDoc, REDES, redesDe, TIPOS, type Brand, type Red } from "./marca";
import { CON_FOTO, DisenoSchema, grafoDe, MAX_LAMINAS } from "./plantillas";
import { ponerFotos } from "./stock";
import { revisar } from "./revision";
import type { Autor } from "./sesion";
import { comoUsuario } from "./quien";
import { asignadoPara } from "./responsables";
import { CRITERIOS, golDe, GUIA, GUIA_LAMINAS } from "./guias";
import { renderizar, siguienteHueco } from "./posts";
import { avance, conAvance, tramo } from "./avance";

/**
 * De un topic a un post por red: Claude redacta el texto y el contenido de la imagen con la voz de la marca,
 * tomando las referencias del lake como guía de estilo. Corre en segundo plano; el post aparece como
 * "Generando" y pasa a "Borrador" (o "Aprobado" si esa red no pide aprobación humana).
 */
type Topic = { id: number; brand_id: number; titulo: string; notas: string; tipo: string; url: string; pillar_id: number | null };

const Salida = z.object({
  titulo_interno: z.string().describe("Nombre corto del post para el calendario (máx. 60 caracteres)"),
  copy: z.string().describe("Texto del post, listo para publicar, con sus hashtags. Sin enlaces."),
  etiqueta: z.string().describe("2 o 3 palabras que identifican el tema; van en la esquina de cada lámina, por ejemplo 'Gobernanza de IA'"),
  laminas: z
    .array(
      z.object({
        tipo: z.enum(["portada", "puntos", "numerada", "tarjeta", "lista", "comparacion", "frase", "diagrama"]),
        fondo: z.enum(["oscuro", "claro", "acento"]).describe("Alterna fondos entre láminas para dar ritmo; 'acento' con moderación"),
        titulo: z.string().describe("Título de la lámina, máx. 90 caracteres. Marca 1 a 3 palabras clave entre *asteriscos* para resaltarlas."),
        texto: z.string().describe("Texto de apoyo, máx. 200 caracteres; puede ir vacío. En 'frase' es el llamado a la acción. En 'comparacion' son los títulos de las dos columnas: 'Título A | Título B'."),
        puntos: z.array(z.string()).describe("De 0 a 5 puntos de máx. 80 caracteres. En 'lista' son las filas. En 'comparacion' cada punto es 'izquierda | derecha'."),
        foto: z.string().describe("Nombre exacto de un archivo de las fotos de la marca, o vacío"),
        busqueda: z.string().describe("Si la lámina lleva foto y no usas una de la marca: 2 a 4 palabras EN INGLÉS para buscar una foto de banco (escenas genéricas: 'team meeting office', 'laptop code screen'). Sin marcas ni nombres propios. Vacío si no lleva foto."),
        forma: z.enum(["ciclo", "flujo", "capas", "sistema"]).describe("Solo cuenta en 'diagrama'; en los demás tipos pon 'flujo'."),
        nodos: z.array(z.object({ texto: z.string(), col: z.number(), fila: z.number(), color: z.enum(["amarillo", "azul", "verde", "rosa", "naranja", "morado", "blanco"]) })).describe("Solo en 'diagrama' con forma 'sistema'. Vacío en lo demás."),
        flechas: z.array(z.object({ de: z.number(), a: z.number(), texto: z.string() })).describe("Solo en 'diagrama' con forma 'sistema'. Vacío en lo demás."),
      }),
    )
    .describe("Las láminas de la imagen, en orden"),
  pilar: z.string().describe("Nombre exacto de un pilar de la lista si el post encaja en uno; vacío si no"),
});

async function redactar(b: Brand, t: Topic, red: Red, idioma: "es" | "en", gol: boolean) {
  const doc = await leerDoc(b);
  const fotos = archivosDe(b.slug, "fotos");
  const refs = await refsPara(b.id,red);
  const recientes = (await all<{ titulo: string; }>("SELECT titulo FROM posts WHERE brand_id = ? AND estado <> 'fallido' AND titulo <> '' ORDER BY id DESC LIMIT 20",b.id)).map((p) => p.titulo);
  const articulo = t.url ? await leerArticulo(t.url) : "";
  const sobreLaMarca = t.tipo === "empresa";

  const system = [
    `Eres quien redacta las redes sociales de ${doc.nombre}. Escribes en ${IDIOMAS[idioma].toLowerCase()}.`,
    doc.descripcion && `Sobre la marca: ${doc.descripcion}`,
    doc.voz && `Voz: ${doc.voz}`,
    doc.si.length && `Lo que la marca sí puede afirmar de sí misma:\n${doc.si.map((x) => `- ${x}`).join("\n")}`,
    doc.no.length && `Lo que nunca debe afirmar:\n${doc.no.map((x) => `- ${x}`).join("\n")}`,
    "Reglas:",
    "- No inventes datos, cifras, clientes, citas ni fechas. Sobre la marca, usa solo lo que está arriba.",
    "- Si el tema es una noticia, usa solo lo que dice el texto de la fuente; si no hay fuente, habla del tema en general sin dar cifras ni fechas concretas.",
    sobreLaMarca ? "- Este post es sobre la marca." : gol ? `- ${golDe(doc.nombre)}` : "- Este post no es un anuncio: aporta al tema. Menciona a la marca solo si viene al caso, y como mucho una vez.",
    "- Nombra a otras empresas o productos en texto; no describas ni pidas sus logos.",
    "- No pongas enlaces en el texto.",
    "- Sin frases hechas de marketing ni exceso de emojis (dos como máximo, o ninguno).",
  ].filter(Boolean).join("\n");

  const prompt = [
    `Red: ${GUIA[red]}`,
    `Tipo de post: ${TIPOS[t.tipo as keyof typeof TIPOS] ?? t.tipo}`,
    `Tema: ${t.titulo}`,
    t.notas && `Notas de quien lo pidió: ${t.notas}`,
    articulo && `Texto de la fuente (${t.url}):\n"""\n${articulo}\n"""`,
    refs.length &&
      `Referencias de estilo (posts que nos gustan; imita su estructura y tono, no copies su contenido):\n${refs
        .map((r, i) => `${i + 1}. [${r.red}] ${r.tipo}. Tono: ${r.tono}. Estructura: ${r.estructura}${r.texto ? `\n   Texto: ${r.texto.slice(0, 500)}` : ""}`)
        .join("\n")}`,
    recientes.length && `Posts recientes (no repitas su enfoque):\n${recientes.map((x) => `- ${x}`).join("\n")}`,
    doc.pilares.length ? `Pilares (opcionales): ${doc.pilares.map((p) => p.nombre).join("; ")}` : "No hay pilares: deja 'pilar' vacío.",
    GUIA_LAMINAS,
    `${CRITERIOS}\nAntes de entregar, repasa tu propio trabajo contra estos criterios y corrige lo que no cumpla: después lo revisa otra persona con esta misma lista.`,
    fotos.length ? `Fotos de la marca disponibles (úsalas solo si el post es sobre la marca o su equipo): ${fotos.join(", ")}` : "La marca no tiene fotos propias.",
    "Hay banco de fotos libres: para temas generales usa 'busqueda', con términos simples y comunes (dos o tres palabras), y varía la búsqueda entre láminas.",
    "Entrega el texto del post y las láminas de su imagen.",
  ].filter(Boolean).join("\n\n");

  const s = await extract({ tier: "alto", paso: `post_${red}`, system, prompt, schema: Salida, maxTokens: 12000 });
  const corta = (x: string, n: number) => (x.length > n ? x.slice(0, n - 1).trimEnd() + "…" : x);
  const diseno = DisenoSchema.parse({
    etiqueta: corta(s.etiqueta, 60),
    laminas: (s.laminas.length ? s.laminas : [{ tipo: "portada" as const, fondo: "oscuro" as const, titulo: t.titulo, texto: "", puntos: [], foto: "", busqueda: "", forma: "flujo" as const, nodos: [], flechas: [] }]).slice(0, MAX_LAMINAS).map((l) => {
      const admite = CON_FOTO.includes(l.tipo);
      const propia = admite && fotos.includes(l.foto);
      const grafo = l.tipo === "diagrama" && l.forma === "sistema" ? grafoDe(l) : { nodos: [], flechas: [] };
      const completo = l.forma === "sistema" ? grafo.nodos.length >= 3 : l.puntos.filter((x) => x.trim()).length >= 3;
      return {
        // Un diagrama necesita al menos tres elementos; con menos se queda como lámina de puntos.
        tipo: l.tipo === "diagrama" && !completo ? ("puntos" as const) : l.tipo,
        forma: l.forma,
        ...grafo,
        fondo: l.fondo,
        titulo: corta(l.titulo, 180),
        texto: corta(l.texto, 420),
        puntos: l.puntos.filter((x) => x.trim()).slice(0, 7).map((x) => corta(x.trim(), 170)),
        // "buscar" se resuelve después con el banco de fotos.
        foto: propia ? l.foto : admite && l.busqueda.trim() ? "buscar" : "",
        busqueda: admite ? corta(l.busqueda, 80) : "",
      };
    }),
  });
  const pilar = s.pilar ? (await get<{ id: number }>("SELECT id FROM pillars WHERE brand_id = ? AND nombre = ?", b.id, s.pilar))?.id : undefined;
  return { titulo: corta(s.titulo_interno, 80), copy: s.copy.trim(), diseno, pillarId: pilar ?? t.pillar_id };
}

/**
 * Crea un post "Generando" por cada red y lo completa en segundo plano. Devuelve los ids.
 * `retener`: redes donde el post queda en borrador aunque la red no pida aprobación (lo pide un agente sin permiso
 * de publicar y ahí la marca publica sola lo aprobado: nada suyo puede salir sin que una persona intervenga).
 */
export async function generarPosts(b: Brand, topicId: number, redes: Red[], quien: Autor, en?: { fecha: string; hora: string; propuestaId: number }, gol = false, retener: ReadonlySet<Red> = new Set()): Promise<number[]> {
  const t = await get<Topic>("SELECT id, brand_id, titulo, notas, tipo, url, pillar_id FROM topics WHERE id = ? AND brand_id = ?", topicId, b.id);
  if (!t) throw new Error("Topic no encontrado.");
  const cfg = await redesDe(b.id);
  const asignado = await asignadoPara(quien.id, b.id);
  const ids: number[] = [];
  for (const red of redes) {
    const c = cfg.find((x) => x.red === red);
    const idioma = c?.idioma ?? "es";
    // En una semana propuesta el día ya viene decidido; si no, el post toma el siguiente día libre de su red.
    const hueco = en ?? await siguienteHueco(b.id, red);
    const id = await insert(
        "INSERT INTO posts (brand_id, topic_id, red, idioma, tipo, pillar_id, titulo, estado, fecha, hora, creado_por, propuesta_id, gol, creado_por_id, asignado_id) VALUES (?, ?, ?, ?, ?, ?, ?, 'generando', ?, ?, ?, ?, ?, ?, ?)",
        b.id, t.id, red, idioma, t.tipo, t.pillar_id, t.titulo.slice(0, 80), hueco?.fecha ?? null, hueco?.hora ?? null, `Claude (pedido por ${quien.nombre})`, en?.propuestaId ?? null, gol ? 1 : 0, quien.id, asignado);
    ids.push(id);
    // A nombre de quien lo pidió: el consumo de Claude queda suyo aunque la generación siga sola.
    // El avance (etapa y %) queda en el post, para la barra de su página.
    void comoUsuario(quien.id, () => conAvance({ post: id }, async () => {
      try {
        await avance("Redactando el texto y las láminas");
        const r = await redactar(b, t, red, idioma, gol);
        const { diseno } = await tramo(35, 50, () => ponerFotos(r.diseno, id));
        await run("UPDATE posts SET titulo = ?, copy = ?, diseno_json = ?, pillar_id = ?, actualizado_en = datetime('now') WHERE id = ?", r.titulo, r.copy, JSON.stringify(diseno), r.pillarId ?? null, id);
        await tramo(50, 75, () => renderizar(id, b, diseno));
        // Revisión de calidad: corrige lo que tiene arreglo y deja anotado lo demás. Si falla, el post sigue.
        await tramo(75, 100, () => revisar(b, id)).catch(() => {});
        // Sin aprobación humana en esa red, el post queda aprobado de una vez.
        // Un post de una propuesta espera a que acepten la semana; no se aprueba solo.
        const auto = c && !c.aprobacion && !en && !retener.has(red);
        await run("UPDATE posts SET estado = ?, aprobado_por = ?, error = NULL, actualizado_en = datetime('now') WHERE id = ? AND estado = 'generando'", auto ? "aprobado" : "borrador", auto ? "Automático (la red no pide aprobación)" : null, id);
      } catch (e) {
        await run("UPDATE posts SET estado = 'fallido', error = ?, actualizado_en = datetime('now') WHERE id = ?", `No se pudo generar: ${errorLegible(e)}`, id);
        // Si ningún post de este topic salió, el topic vuelve a quedar disponible.
        await run("UPDATE topics SET estado = 'nuevo' WHERE id = ? AND estado = 'usado' AND NOT EXISTS (SELECT 1 FROM posts WHERE topic_id = ? AND estado <> 'fallido')", t.id, t.id);
      }
    }));
  }
  await run("UPDATE topics SET estado = 'usado' WHERE id = ?", t.id);
  return ids;
}

/** Espera a que estos posts terminen de generarse y dice cuántos salieron bien. */
export async function esperarPosts(ids: number[], maxMin = 12): Promise<{ listos: number; fallidos: number }> {
  if (!ids.length) return { listos: 0, fallidos: 0 };
  const marcas = ids.map(() => "?").join(",");
  const cuenta = async () => await all<{ estado: string; n: number }>(`SELECT estado, COUNT(*) n FROM posts WHERE id IN (${marcas}) GROUP BY estado`, ...ids);
  const hasta = Date.now() + maxMin * 60_000;
  while (Date.now() < hasta && (await cuenta()).some((c) => c.estado === "generando")) await new Promise((r) => setTimeout(r, 2000));
  const c = await cuenta();
  const fallidos = c.find((x) => x.estado === "fallido")?.n ?? 0;
  return { listos: c.filter((x) => x.estado !== "fallido" && x.estado !== "generando").reduce((a, x) => a + x.n, 0), fallidos };
}

/** Al arrancar: lo que quedó "Generando" de una sesión anterior ya no va a terminar. */
export async function cerrarGeneracionesHuerfanas() {
  await run("UPDATE posts SET estado = 'fallido', error = 'La app se reinició mientras se generaba. Vuelve a generarlo.' WHERE estado = 'generando'");
}

export const nombreRed = (r: string) => REDES[r as Red] ?? r;
