import { z } from "zod";
import { all, get, run } from "./db";
import { errorLegible, extract } from "./llm";
import { leerArticulo } from "./fuentes";
import { refsPara } from "./referencias";
import { archivosDe, IDIOMAS, leerDoc, REDES, redesDe, TIPOS, type Brand, type Red } from "./marca";
import { DisenoSchema } from "./plantillas";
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
  plantilla: z.enum(["titular", "claro", "foto", "carrusel"]).describe("titular: frase fuerte sobre fondo oscuro. claro: lo mismo sobre fondo claro. foto: foto de la marca con titular (solo para temas de la empresa o su equipo). carrusel: de 3 a 6 láminas para explicar algo paso a paso."),
  etiqueta: z.string().describe("2 o 3 palabras que van arriba de la imagen, por ejemplo 'Actualidad tech'"),
  titular: z.string().describe("Frase principal de la imagen, máx. 110 caracteres. Marca 1 a 3 palabras clave entre *asteriscos*."),
  cuerpo: z.string().describe("Una o dos frases de apoyo bajo el titular, máx. 220 caracteres. Puede ir vacío."),
  foto: z.string().describe("Nombre exacto de un archivo de la lista de fotos, o vacío"),
  laminas: z.array(z.object({ titulo: z.string().describe("máx. 60 caracteres"), texto: z.string().describe("máx. 200 caracteres") })).describe("Solo para carrusel: de 3 a 6 láminas. Vacío en las demás plantillas."),
  cierre: z.string().describe("Solo para carrusel: frase de la última lámina, máx. 80 caracteres"),
  pilar: z.string().describe("Nombre exacto de un pilar de la lista si el post encaja en uno; vacío si no"),
});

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
    fotos.length ? `Fotos de la marca disponibles: ${fotos.join(", ")}` : "No hay fotos: no uses la plantilla 'foto'.",
    "Entrega el texto del post y el contenido de su imagen.",
  ].filter(Boolean).join("\n\n");

  const s = await extract({ tier: "alto", paso: `post_${red}`, system, prompt, schema: Salida, maxTokens: 8000 });
  const corta = (x: string, n: number) => (x.length > n ? x.slice(0, n - 1).trimEnd() + "…" : x);
  const plantilla = s.plantilla === "foto" && !fotos.includes(s.foto) ? "titular" : s.plantilla === "carrusel" && s.laminas.length < 2 ? "titular" : s.plantilla;
  const diseno = DisenoSchema.parse({
    plantilla,
    etiqueta: corta(s.etiqueta, 60),
    titular: corta(s.titular, 220),
    cuerpo: corta(s.cuerpo, 420),
    foto: fotos.includes(s.foto) ? s.foto : "",
    laminas: plantilla === "carrusel" ? s.laminas.slice(0, 8).map((l) => ({ titulo: corta(l.titulo, 90), texto: corta(l.texto, 320) })) : [],
    cierre: corta(s.cierre, 120),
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
        run("UPDATE posts SET titulo = ?, copy = ?, diseno_json = ?, pillar_id = ?, actualizado_en = datetime('now') WHERE id = ?", r.titulo, r.copy, JSON.stringify(r.diseno), r.pillarId ?? null, id);
        await renderizar(id, b, r.diseno);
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
