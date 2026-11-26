import { z } from "zod";
import { all, get, run } from "./db";
import { errorLegible, extract } from "./llm";
import { leerArticulo } from "./fuentes";
import { refsPara } from "./referencias";
import { archivosDe, IDIOMAS, leerDoc, REDES, redesDe, TIPOS, type Brand, type Red } from "./marca";
import { CON_FOTO, DisenoSchema, MAX_LAMINAS } from "./plantillas";
import { ponerFotos } from "./stock";
import { revisar } from "./revision";
import { renderizar, siguienteHueco } from "./posts";

/**
 * De un topic a un post por red: Claude redacta el texto y el contenido de la imagen con la voz de la marca,
 * tomando las referencias del lake como guía de estilo. Corre en segundo plano; el post aparece como
 * "Generando" y pasa a "Borrador" (o "Aprobado" si esa red no pide aprobación humana).
 */
type Topic = { id: number; brand_id: number; titulo: string; notas: string; tipo: string; url: string; pillar_id: number | null };

const GUIA: Record<Red, string> = {
  linkedin: "LinkedIn: gancho en la primera línea, párrafos cortos con saltos de línea, entre 600 y 1,300 caracteres, cierre con una pregunta o una idea, de 3 a 5 hashtags al final.",
  instagram: "Instagram: la imagen lleva el mensaje; el texto es breve (300 a 700 caracteres), cercano, con 5 a 8 hashtags al final.",
  facebook: "Facebook: texto conversacional de 200 a 600 caracteres, uno o dos hashtags como máximo.",
  x: "X: máximo 270 caracteres, directo, sin hashtags o con uno solo.",
};

const Salida = z.object({
  titulo_interno: z.string().describe("Nombre corto del post para el calendario (máx. 60 caracteres)"),
  copy: z.string().describe("Texto del post, listo para publicar, con sus hashtags. Sin enlaces."),
  etiqueta: z.string().describe("2 o 3 palabras que identifican el tema; van en la esquina de cada lámina, por ejemplo 'Gobernanza de IA'"),
  laminas: z
    .array(
      z.object({
        tipo: z.enum(["portada", "puntos", "numerada", "tarjeta", "lista", "comparacion", "frase"]),
        fondo: z.enum(["oscuro", "claro", "acento"]).describe("Alterna fondos entre láminas para dar ritmo; 'acento' con moderación"),
        titulo: z.string().describe("Título de la lámina, máx. 90 caracteres. Marca 1 a 3 palabras clave entre *asteriscos* para resaltarlas."),
        texto: z.string().describe("Texto de apoyo, máx. 200 caracteres; puede ir vacío. En 'frase' es el llamado a la acción. En 'comparacion' son los títulos de las dos columnas: 'Título A | Título B'."),
        puntos: z.array(z.string()).describe("De 0 a 5 puntos de máx. 80 caracteres. En 'lista' son las filas. En 'comparacion' cada punto es 'izquierda | derecha'."),
        foto: z.string().describe("Nombre exacto de un archivo de las fotos de la marca, o vacío"),
        busqueda: z.string().describe("Si la lámina lleva foto y no usas una de la marca: 2 a 4 palabras EN INGLÉS para buscar una foto de banco (escenas genéricas: 'team meeting office', 'laptop code screen'). Sin marcas ni nombres propios. Vacío si no lleva foto."),
      }),
    )
    .describe("Las láminas de la imagen, en orden"),
  pilar: z.string().describe("Nombre exacto de un pilar de la lista si el post encaja en uno; vacío si no"),
});

const GUIA_LAMINAS = `Cómo armar la imagen. Tú eliges el tipo de cada lámina y escribes su texto; el diseño lo pone la plantilla.
Tipos de lámina:
- portada: titular grande sobre foto. Abre casi todos los posts.
- puntos: título y de 2 a 4 puntos cortos, con foto a media lámina.
- numerada: un paso de una secuencia (el número lo pone la plantilla, no lo escribas), con título corto EN MAYÚSCULAS, una explicación y foto.
- tarjeta: tarjeta blanca con foto, título y de 2 a 4 puntos. Para presentar un servicio o un concepto.
- lista: lista de verificación de 3 a 5 filas cortas. Sin foto.
- comparacion: dos columnas enfrentadas (antes/después, A contra B) con 3 o 4 filas. Sin foto.
- frase: frase de cierre y un llamado corto. Cierra los carruseles.
Formato:
- Carrusel de 4 a 7 láminas cuando el tema se explica por pasos o partes: portada, desarrollo (varía los tipos, no repitas el mismo tres veces seguidas) y una 'frase' de cierre.
- Una sola lámina cuando el mensaje cabe en una idea: una 'portada', 'lista', 'comparacion' o 'tarjeta'.
- Poco texto por lámina: se lee en dos segundos.
- Las láminas con foto se ven mejor: en portada, puntos, numerada, tarjeta y frase pon foto de la marca o una búsqueda.`;

async function redactar(b: Brand, t: Topic, red: Red, idioma: "es" | "en") {
  const doc = leerDoc(b);
  const fotos = archivosDe(b.slug, "fotos");
  const refs = refsPara(b.id, red);
  const recientes = all<{ titulo: string }>("SELECT titulo FROM posts WHERE brand_id = ? AND estado <> 'fallido' AND titulo <> '' ORDER BY id DESC LIMIT 20", b.id).map((p) => p.titulo);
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
    sobreLaMarca ? "- Este post es sobre la marca." : "- Este post no es un anuncio: aporta al tema. Menciona a la marca solo si viene al caso, y como mucho una vez.",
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
    fotos.length ? `Fotos de la marca disponibles (úsalas solo si el post es sobre la marca o su equipo): ${fotos.join(", ")}` : "La marca no tiene fotos propias.",
    "Hay banco de fotos libres: para temas generales usa 'busqueda', con términos simples y comunes (dos o tres palabras), y varía la búsqueda entre láminas.",
    "Entrega el texto del post y las láminas de su imagen.",
  ].filter(Boolean).join("\n\n");

  const s = await extract({ tier: "alto", paso: `post_${red}`, system, prompt, schema: Salida, maxTokens: 12000 });
  const corta = (x: string, n: number) => (x.length > n ? x.slice(0, n - 1).trimEnd() + "…" : x);
  const diseno = DisenoSchema.parse({
    etiqueta: corta(s.etiqueta, 60),
    laminas: (s.laminas.length ? s.laminas : [{ tipo: "portada" as const, fondo: "oscuro" as const, titulo: t.titulo, texto: "", puntos: [], foto: "", busqueda: "" }]).slice(0, MAX_LAMINAS).map((l) => {
      const admite = CON_FOTO.includes(l.tipo);
      const propia = admite && fotos.includes(l.foto);
      return {
        tipo: l.tipo,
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
  const pilar = s.pilar ? get<{ id: number }>("SELECT id FROM pillars WHERE brand_id = ? AND nombre = ?", b.id, s.pilar)?.id : undefined;
  return { titulo: corta(s.titulo_interno, 80), copy: s.copy.trim(), diseno, pillarId: pilar ?? t.pillar_id };
}

/** Crea un post "Generando" por cada red y lo completa en segundo plano. Devuelve los ids. */
export function generarPosts(b: Brand, topicId: number, redes: Red[], quien: string): number[] {
  const t = get<Topic>("SELECT id, brand_id, titulo, notas, tipo, url, pillar_id FROM topics WHERE id = ? AND brand_id = ?", topicId, b.id);
  if (!t) throw new Error("Topic no encontrado.");
  const cfg = redesDe(b.id);
  const ids: number[] = [];
  for (const red of redes) {
    const c = cfg.find((x) => x.red === red);
    const idioma = c?.idioma ?? "es";
    const hueco = siguienteHueco(b.id, red);
    const id = Number(
      run(
        "INSERT INTO posts (brand_id, topic_id, red, idioma, tipo, pillar_id, titulo, estado, fecha, hora, creado_por) VALUES (?, ?, ?, ?, ?, ?, ?, 'generando', ?, ?, ?)",
        b.id, t.id, red, idioma, t.tipo, t.pillar_id, t.titulo.slice(0, 80), hueco?.fecha ?? null, hueco?.hora ?? null, `Claude (pedido por ${quien})`,
      ).lastInsertRowid,
    );
    ids.push(id);
    void (async () => {
      try {
        const r = await redactar(b, t, red, idioma);
        const { diseno } = await ponerFotos(r.diseno, id);
        run("UPDATE posts SET titulo = ?, copy = ?, diseno_json = ?, pillar_id = ?, actualizado_en = datetime('now') WHERE id = ?", r.titulo, r.copy, JSON.stringify(diseno), r.pillarId ?? null, id);
        await renderizar(id, b, diseno);
        // Revisión de calidad: corrige lo que tiene arreglo y deja anotado lo demás. Si falla, el post sigue.
        await revisar(b, id).catch(() => {});
        // Sin aprobación humana en esa red, el post queda aprobado de una vez.
        const auto = c && !c.aprobacion;
        run("UPDATE posts SET estado = ?, aprobado_por = ?, error = NULL, actualizado_en = datetime('now') WHERE id = ? AND estado = 'generando'", auto ? "aprobado" : "borrador", auto ? "Automático (la red no pide aprobación)" : null, id);
      } catch (e) {
        run("UPDATE posts SET estado = 'fallido', error = ?, actualizado_en = datetime('now') WHERE id = ?", `No se pudo generar: ${errorLegible(e)}`, id);
        // Si ningún post de este topic salió, el topic vuelve a quedar disponible.
        run("UPDATE topics SET estado = 'nuevo' WHERE id = ? AND estado = 'usado' AND NOT EXISTS (SELECT 1 FROM posts WHERE topic_id = ? AND estado <> 'fallido')", t.id, t.id);
      }
    })();
  }
  run("UPDATE topics SET estado = 'usado' WHERE id = ?", t.id);
  return ids;
}

/** Al arrancar: lo que quedó "Generando" de una sesión anterior ya no va a terminar. */
export function cerrarGeneracionesHuerfanas() {
  run("UPDATE posts SET estado = 'fallido', error = 'La app se reinició mientras se generaba. Vuelve a generarlo.' WHERE estado = 'generando'");
}

export const nombreRed = (r: string) => REDES[r as Red] ?? r;
