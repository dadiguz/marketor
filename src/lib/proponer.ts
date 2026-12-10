import { createHash } from "node:crypto";
import { z } from "zod";
import { all, get, run } from "./db";
import { buscarEnWeb, extract } from "./llm";
import { recientes, rssDe, urlPublica } from "./fuentes";
import { leerDoc, type Brand, type Red } from "./marca";
import { esperarPosts, generarPosts } from "./generar";
import type { Autor } from "./sesion";
import { usuarioEnCurso } from "./quien";

/**
 * Propone topics. Siempre busca fuera (Claude con búsqueda web) y cruza lo que encuentra con lo más
 * reciente de las fuentes guardadas: un tema que aparece en los dos lados pesa más. De ahí salen tres
 * topics con sus enlaces, y los sitios de donde salieron se guardan como fuentes RSS cuando tienen feed,
 * para que la siguiente propuesta ya parta de ellos.
 */
export const MAX_PROPUESTAS = 10;

const Propuesta = z.object({
  topics: z
    .array(
      z.object({
        titulo: z.string().describe("El tema, en una frase clara de máx. 110 caracteres, como titular de un post"),
        angulo: z.string().describe("Desde dónde lo contaría la marca y qué le aporta a su público, en 1 o 2 frases"),
        por_que_ahora: z.string().describe("Qué pasó o qué se está discutiendo estos días que lo hace oportuno, en una frase, sin inventar cifras"),
        url_principal: z.string().describe("La página que mejor lo respalda. Copiada exacta de las listas; nunca inventada."),
        otras_urls: z.array(z.string()).describe("De 0 a 3 páginas más de las listas que hablan de lo mismo"),
        en_fuentes_guardadas: z.boolean().describe("true si el tema también aparece en las fuentes guardadas de la marca"),
        pilar: z.string().describe("Nombre exacto de un pilar de la lista si encaja; vacío si no"),
      }),
    )
    .describe("Los temas pedidos, distintos entre sí, del más fuerte al menos"),
});

const sitio = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

export async function proponerTopics(b: Brand, cuantos = 3, quien?: Autor): Promise<{ topics: number; fuentesNuevas: string[]; busquedas: number; cruzados: number }> {
  const n = Math.max(1, Math.min(MAX_PROPUESTAS, Math.round(cuantos) || 3));
  const doc = await leerDoc(b);
  const guardadas = await recientes(b.id);
  const yaVistos = (await all<{ titulo: string; }>("SELECT titulo FROM topics WHERE brand_id = ? ORDER BY id DESC LIMIT 40",b.id)).map((t) => t.titulo);
  const hoy = new Date().toISOString().slice(0, 10);
  const marca = [
    `Marca: ${doc.nombre}.`,
    doc.descripcion && `A qué se dedica: ${doc.descripcion}`,
    doc.pilares.length ? `Temas de los que suele hablar: ${doc.pilares.map((p) => p.nombre).join("; ")}` : "",
  ].filter(Boolean).join("\n");
  const listaGuardadas = guardadas.map((e, i) => `G${i + 1}. [${e.fuente}] ${e.titulo} — ${e.url}`).join("\n");

  // 1. Fuera: qué se está hablando estos días.
  const web = await buscarEnWeb({
    tier: "medio",
    paso: "proponer_buscar",
    maxBusquedas: Math.min(10, 4 + Math.ceil(n / 2)),
    system:
      "Eres quien investiga temas para las redes sociales de una empresa. Buscas en la web qué se está hablando ESTOS DÍAS en el mundo de la tecnología que le importe al público de la marca. Prefieres noticias y análisis de los últimos 14 días, de medios y blogs serios, en español o en inglés. No inventas nada: solo reportas lo que encuentras, con su dirección.",
    prompt: [
      `Hoy es ${hoy}.`,
      marca,
      guardadas.length ? `Lo más reciente de las fuentes que la marca ya sigue (búscale respaldo o contraste fuera; no te limites a esto):\n${listaGuardadas}` : "La marca todavía no sigue ninguna fuente: descubre tú de dónde sacar temas.",
      yaVistos.length ? `Temas que ya tiene (no los repitas):\n${yaVistos.map((t) => `- ${t}`).join("\n")}` : "",
      `Haz varias búsquedas distintas y entrega entre ${n + 2} y ${n + 5} hallazgos. De cada uno: de qué trata, por qué importa ahora y la dirección exacta de la página.`,
    ].filter(Boolean).join("\n\n"),
  });
  if (!web.paginas.length) throw new Error("La búsqueda en la web no devolvió resultados. Intenta de nuevo en un momento.");

  // 2. Cruce: tres temas, cada uno amarrado a páginas reales.
  const permitidas = new Map<string, string>([...web.paginas.map((p) => [p.url, p.titulo] as const), ...guardadas.map((e) => [e.url, e.titulo] as const)]);
  const { topics } = await extract({
    tier: "alto",
    paso: "proponer_elegir",
    schema: Propuesta,
    maxTokens: 3000 + n * 1200,
    system: [
      "Eliges los temas de los que una empresa va a publicar en redes. Recibes lo que se encontró en la web y lo más reciente de las fuentes que la marca ya sigue.",
      "Cómo elegir: pesa más un tema que aparece en los dos lados (web y fuentes guardadas) o en varias páginas distintas; debe ser actual, importarle al público de la marca y dar para un post que aporte, no para un anuncio.",
      `Entrega exactamente ${n} tema(s), distintos entre sí y distintos de los que la marca ya tiene. Si lo encontrado no da para tantos temas con respaldo real, entrega menos.`,
      "Las direcciones se copian exactas de las listas. No inventes direcciones, cifras, fechas ni citas.",
      "Escribe en español.",
    ].join("\n"),
    prompt: [
      `Hoy es ${hoy}.`,
      marca,
      `Lo que se encontró en la web:\n${web.texto.slice(0, 12000)}`,
      `Páginas consultadas en la web:\n${web.paginas.slice(0, 40).map((p) => `- ${p.titulo}${p.fecha ? ` (${p.fecha})` : ""} — ${p.url}`).join("\n")}`,
      guardadas.length ? `Lo más reciente de las fuentes guardadas:\n${guardadas.map((e, i) => `G${i + 1}. [${e.fuente}] ${e.titulo} — ${e.url}${e.resumen ? `\n    ${e.resumen}` : ""}`).join("\n")}` : "La marca no tiene fuentes guardadas todavía.",
      yaVistos.length ? `Temas que ya tiene (no los repitas):\n${yaVistos.map((t) => `- ${t}`).join("\n")}` : "",
      doc.pilares.length ? `Pilares: ${doc.pilares.map((p) => p.nombre).join("; ")}` : "No hay pilares: deja 'pilar' vacío.",
    ].filter(Boolean).join("\n\n"),
  });

  // 3. Guardar los topics, solo con direcciones que de verdad salieron de la búsqueda o de las fuentes.
  let creados = 0;
  let cruzados = 0;
  const usadas: string[] = [];
  for (const t of topics.slice(0, n)) {
    const urls = [t.url_principal, ...t.otras_urls].map((u) => u.trim()).filter((u) => permitidas.has(u) && urlPublica(u));
    if (!t.titulo.trim() || !urls.length) continue;
    const guid = `prop:${createHash("sha1").update(urls[0]).digest("hex").slice(0, 16)}`;
    if (await get("SELECT 1 FROM topics WHERE brand_id = ? AND guid = ?", b.id, guid)) continue;
    const pilar = t.pilar ? (await get<{ id: number }>("SELECT id FROM pillars WHERE brand_id = ? AND nombre = ?", b.id, t.pilar))?.id ?? null : null;
    const notas = [
      t.angulo.trim(),
      t.por_que_ahora.trim() && `Por qué ahora: ${t.por_que_ahora.trim()}`,
      t.en_fuentes_guardadas ? "También aparece en tus fuentes guardadas." : "",
      `Fuentes: ${urls.map((u) => `${sitio(u)} (${u})`).join("; ")}`,
    ].filter(Boolean).join("\n");
    await run("INSERT INTO topics (brand_id, titulo, notas, tipo, pillar_id, url, guid, creado_por, creado_por_id) VALUES (?, ?, ?, 'actualidad', ?, ?, ?, 'Propuesto por Claude', ?)", b.id, t.titulo.trim().slice(0, 200), notas.slice(0, 2000), pilar, urls[0], guid, quien?.id ?? usuarioEnCurso());
    creados++;
    if (t.en_fuentes_guardadas) cruzados++;
    usadas.push(...urls);
  }

  // 4. Los sitios de donde salieron los temas se quedan como fuentes, si tienen RSS.
  const conocidos = new Set((await all<{ url: string; }>("SELECT url FROM sources WHERE brand_id = ?",b.id)).map((s) => sitio(s.url)));
  const nuevos = [...new Set(usadas.map(sitio))].filter((s) => s && !conocidos.has(s) && !/(^|\.)(x|twitter|youtube|linkedin|facebook|instagram|reddit)\.com$/.test(s)).slice(0, Math.max(5, n));
  const fuentesNuevas: string[] = [];
  await Promise.all(
    nuevos.map(async (s) => {
      const rss = await rssDe(`https://${s}`);
      if (!rss || await get("SELECT 1 FROM sources WHERE brand_id = ? AND url = ?", b.id, rss)) return;
      await run("INSERT INTO sources (brand_id, tipo, nombre, url) VALUES (?, 'rss', ?, ?)", b.id, s, rss);
      fuentesNuevas.push(s);
    }),
  );
  return { topics: creados, fuentesNuevas, busquedas: web.busquedas, cruzados };
}

/**
 * Propone posts: cada elemento del plan es un tema con las redes donde sale (y, en una semana propuesta, su día). Usa primero los topics
 * sin usar; si no alcanzan, propone los que faltan (búsqueda web cruzada con las fuentes) y sigue.
 * Termina cuando los posts ya están listos para revisar.
 */
export type Plan = { redes: Red[]; fecha?: string; hora?: string };

export async function proponerPosts(b: Brand, plan: Plan[], quien: Autor, propuestaId?: number, gol = false, retener: ReadonlySet<Red> = new Set()): Promise<{ posts: number; fallidos: number; topicsNuevos: number; sinTopic: number }> {
  const sinUsar = async () =>
    // Un topic con un post vivo ya se usó, aunque siga marcado como nuevo (pasa si su post falló y luego se recuperó).
    await all<{ id: number }>("SELECT id FROM topics t WHERE brand_id = ? AND estado = 'nuevo' AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.topic_id = t.id AND p.estado <> 'fallido') ORDER BY id DESC LIMIT ?", b.id, plan.length);
  let topics = await sinUsar();
  let topicsNuevos = 0;
  if ((topics).length < plan.length) {
    try {
      topicsNuevos = (await proponerTopics(b, Math.min(MAX_PROPUESTAS, plan.length - (topics).length), quien)).topics;
    } catch (e) {
      // Sin topics no hay nada que generar; con algunos, se sigue con los que hay.
      if (!topics.length) throw e;
    }
    topics = await sinUsar();
  }
  const ids: number[] = [];
  for (const [i, p] of plan.slice(0, topics.length).entries()) ids.push(...(await generarPosts(b, topics[i].id, p.redes, quien, propuestaId && p.fecha ? { fecha: p.fecha, hora: p.hora ?? "10:00", propuestaId } : undefined, gol, retener)));
  // El trabajo termina cuando los posts ya están redactados, dibujados y revisados.
  const r = await esperarPosts(ids);
  return { posts: r.listos, fallidos: r.fallidos, topicsNuevos, sinTopic: Math.max(0, plan.length - topics.length) };
}
