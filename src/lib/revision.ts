import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { run } from "./db";
import { carpetaPost } from "./paths";
import { errorLegible, extract, type Imagen } from "./llm";
import { leerDoc, type Brand } from "./marca";
import { CON_FOTO, disenoDe, type Diseno } from "./plantillas";
import { getPost, renderizar } from "./posts";
import { ponerFotos } from "./stock";

/**
 * Revisión de calidad de un post ya generado. Dos pasos:
 * 1. Medición: Chrome dice en qué láminas el texto no cabe (medidas.json).
 * 2. Revisión visual: Claude mira las imágenes finales, como las vería quien publica, y califica.
 * Si encuentra problemas graves que se arreglan solos (texto que no cabe, foto que no va con el tema,
 * una errata), corrige una vez, vuelve a generar y revisa de nuevo. Lo que quede se muestra en el post
 * para que una persona decida. La revisión nunca aprueba ni publica nada.
 */
export type Observacion = { lamina: number; gravedad: "menor" | "grave"; texto: string };
export type Revision = { calificacion: number; resumen: string; observaciones: Observacion[]; corregidas: number; fecha: string; error?: string };

export function revisionDe(json: string | null): Revision | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as Revision;
  } catch {
    return null;
  }
}

const Dictamen = z.object({
  calificacion: z.number().describe("Del 1 al 10: qué tan listo está el post para publicarse tal cual"),
  resumen: z.string().describe("Una frase con el veredicto"),
  laminas: z.array(
    z.object({
      lamina: z.number().describe("Número de lámina, empezando en 1"),
      gravedad: z.enum(["ninguna", "menor", "grave"]),
      problemas: z.array(z.string()).describe("Problemas concretos de esta lámina, cada uno en una frase corta. Vacío si está bien."),
      titulo_corregido: z.string().describe("Solo si el título no cabe, tiene una errata o no se entiende: el título corregido (más corto si no cabía), conservando los *asteriscos*. Vacío si no cambia."),
      texto_corregido: z.string().describe("Igual, para el texto de apoyo. Vacío si no cambia."),
      nueva_busqueda: z.string().describe("Solo si la foto no va con el tema, distrae o se ve mal: 2 o 3 palabras comunes EN INGLÉS para buscar otra. Vacío si la foto está bien o la lámina no lleva foto."),
    }),
  ),
  texto_del_post: z.array(z.string()).describe("Problemas del texto que acompaña a la imagen (erratas, afirmaciones no permitidas, enlaces, tono fuera de la voz de la marca). Vacío si está bien."),
});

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

async function dictaminar(b: Brand, postId: number, d: Diseno, copy: string) {
  const doc = leerDoc(b);
  const fuera = desbordes(postId);
  const imgs = await imagenes(postId, d.laminas.length);
  if (!imgs.length) throw new Error("El post no tiene imágenes que revisar.");
  return extract({
    tier: "medio",
    paso: "revisar_post",
    maxTokens: 6000,
    schema: Dictamen,
    imagenes: imgs,
    system: [
      `Eres quien revisa la calidad de las publicaciones de ${doc.nombre} antes de que salgan. Eres exigente y concreto: señalas solo problemas reales que alguien del público notaría, no gustos personales.`,
      "Revisa cada lámina, en este orden de importancia:",
      "1. Legibilidad: texto cortado, encimado, fuera de la lámina o con poco contraste contra el fondo o la foto.",
      "2. Marca: el logo se ve completo y se distingue del fondo.",
      "3. Texto: erratas, frases a medias, mayúsculas raras, texto en otro idioma, demasiado texto para leerse en dos segundos.",
      "4. Foto: que tenga que ver con lo que dice la lámina y no distraiga ni contradiga el mensaje (por ejemplo, palabras legibles dentro de la foto que no vienen al caso).",
      "5. Conjunto: que el carrusel se entienda de corrido, sin láminas repetidas ni saltos, y que cierre.",
      "'grave' es lo que impediría publicar (texto cortado, logo ilegible, errata, foto fuera de lugar). 'menor' es mejorable pero publicable.",
      doc.no.length ? `La marca nunca debe afirmar:\n${doc.no.map((x) => `- ${x}`).join("\n")}` : "",
      "Responde en español.",
    ].filter(Boolean).join("\n"),
    prompt: [
      `Estas son las ${imgs.length} láminas del post, en orden.`,
      fuera.length ? `La medición automática detectó texto que no cabe en las láminas: ${fuera.join(", ")}. Confírmalo en la imagen y, si es así, entrega un texto más corto.` : "La medición automática no detectó texto desbordado.",
      `Contenido de cada lámina (para proponer correcciones):\n${d.laminas.map((l, i) => `${i + 1}. [${l.tipo}] título: ${l.titulo} | texto: ${l.texto} | puntos: ${l.puntos.join(" / ") || "—"} | foto: ${l.foto ? (l.foto.startsWith("stock:") ? `de banco, búsqueda "${l.busqueda}"` : "de la marca") : "sin foto"}`).join("\n")}`,
      `Texto que acompaña al post:\n"""\n${copy}\n"""`,
    ].join("\n\n"),
  });
}

const aObservaciones = (x: z.infer<typeof Dictamen>): Observacion[] => [
  ...x.laminas.filter((l) => l.gravedad !== "ninguna").flatMap((l) => l.problemas.map((texto) => ({ lamina: l.lamina, gravedad: l.gravedad as "menor" | "grave", texto }))),
  ...x.texto_del_post.map((texto) => ({ lamina: 0, gravedad: "menor" as const, texto })),
];

/** Revisa un post. Con `corregir`, arregla una vez lo grave que tiene arreglo automático y vuelve a revisar. */
export async function revisar(b: Brand, postId: number, corregir = true): Promise<Revision> {
  const p = getPost(postId);
  if (!p) throw new Error("Post no encontrado.");
  let d = disenoDe(p.diseno_json);
  let corregidas = 0;
  try {
    let x = await dictaminar(b, postId, d, p.copy);
    if (corregir) {
      const laminas = d.laminas.map((l, i) => {
        const o = x.laminas.find((y) => y.lamina === i + 1 && y.gravedad === "grave");
        if (!o) return l;
        const n = { ...l };
        if (o.titulo_corregido.trim()) n.titulo = o.titulo_corregido.trim().slice(0, 180);
        if (o.texto_corregido.trim() && l.tipo !== "comparacion") n.texto = o.texto_corregido.trim().slice(0, 420);
        // Solo se cambian fotos de banco; las de la marca las eligió alguien o son del equipo.
        if (o.nueva_busqueda.trim() && CON_FOTO.includes(l.tipo) && !(l.foto && !l.foto.startsWith("stock:"))) {
          n.busqueda = o.nueva_busqueda.trim().slice(0, 80);
          n.foto = "buscar";
        }
        if (JSON.stringify(n) !== JSON.stringify(l)) corregidas++;
        return n;
      });
      if (corregidas) {
        d = (await ponerFotos({ ...d, laminas }, postId + 7)).diseno;
        run("UPDATE posts SET diseno_json = ?, actualizado_en = datetime('now') WHERE id = ?", JSON.stringify(d), postId);
        await renderizar(postId, b, d);
        x = await dictaminar(b, postId, d, p.copy);
      }
    }
    const r: Revision = { calificacion: Math.max(1, Math.min(10, Math.round(x.calificacion))), resumen: x.resumen, observaciones: aObservaciones(x), corregidas, fecha: new Date().toISOString() };
    run("UPDATE posts SET revision_json = ? WHERE id = ?", JSON.stringify(r), postId);
    return r;
  } catch (e) {
    const r: Revision = { calificacion: 0, resumen: "", observaciones: [], corregidas, fecha: new Date().toISOString(), error: errorLegible(e) };
    run("UPDATE posts SET revision_json = ? WHERE id = ?", JSON.stringify(r), postId);
    return r;
  }
}
