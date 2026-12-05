import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { all, get, run } from "./db";
import { carpetaMarca } from "./paths";
import { nombreSeguro } from "./text";
import { errorLegible, extract } from "./llm";
import { extensionValida } from "./marca";

/**
 * Lake de referencias: screenshots de posts (propios o ajenos) que sirven de guía de estilo.
 * Claude lee cada uno una sola vez y guarda de qué trata y cómo está armado. Nunca se republican.
 */
export type Ref = { id: number; archivo: string; analizado: number; red: string; tema: string; tipo: string; tono: string; estructura: string; texto: string; error: string | null };

export const listarRefs = async (brandId: number) => await all<Ref>("SELECT id, archivo, analizado, red, tema, tipo, tono, estructura, texto, error FROM refs WHERE brand_id = ? ORDER BY id DESC", brandId);

/** Guarda un screenshot. Devuelve false si el archivo no es una imagen aceptada. */
export async function guardarRef(brandId: number, slug: string, nombre: string, datos: Buffer): Promise<boolean> {
  if (!extensionValida("referencias", nombre) || datos.length > 12_000_000) return false;
  const dir = carpetaMarca(slug, "referencias");
  let f = nombreSeguro(nombre);
  for (let i = 2; fs.existsSync(path.join(dir, f)); i++) f = nombreSeguro(nombre).replace(/(\.[a-z0-9]+)$/, `-${i}$1`);
  fs.writeFileSync(path.join(dir, f), datos);
  await run("INSERT INTO refs (brand_id, archivo) VALUES (?, ?)", brandId, f);
  return true;
}

export async function borrarRef(brandId: number, slug: string, id: number) {
  const r = await get<{ archivo: string }>("SELECT archivo FROM refs WHERE id = ? AND brand_id = ?", id, brandId);
  if (!r) return;
  await run("DELETE FROM refs WHERE id = ?", id);
  fs.rmSync(path.join(carpetaMarca(slug, "referencias"), r.archivo), { force: true });
}

const Analisis = z.object({
  red: z.enum(["linkedin", "instagram", "facebook", "x", "otra"]).describe("Red social donde se tomó el screenshot"),
  tema: z.string().describe("De qué trata el post, en una frase"),
  tipo: z.string().describe("Tipo de post: anuncio, noticia, opinión, tutorial, cultura de equipo, efeméride, carrusel educativo, etc."),
  tono: z.string().describe("Tono y voz del texto, en pocas palabras"),
  estructura: z.string().describe("Cómo está armado: gancho inicial, largo, saltos de línea, emojis, hashtags, y qué muestra la imagen (composición, colores, cantidad de texto)"),
  texto: z.string().describe("Texto del post transcrito tal cual (sin la interfaz de la red). Vacío si no se lee."),
});

async function analizar(slug: string, r: { id: number; archivo: string }) {
  try {
    // Se reduce a 1568 px de lado mayor: suficiente para leer el texto y más barato.
    const jpg = await sharp(path.join(carpetaMarca(slug, "referencias"), r.archivo), { failOn: "none" }).rotate().resize({ width: 1568, height: 1568, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
    const a = await extract({
      tier: "medio",
      paso: "leer_referencia",
      system: "Analizas screenshots de publicaciones en redes sociales para usarlos como referencia de estilo. Describe solo lo que se ve. Responde en español.",
      prompt: "Analiza este screenshot de un post.",
      schema: Analisis,
      imagenes: [{ tipo: "image/jpeg", base64: jpg.toString("base64") }],
      maxTokens: 4000,
    });
    await run("UPDATE refs SET analizado = 1, red = ?, tema = ?, tipo = ?, tono = ?, estructura = ?, texto = ?, error = NULL WHERE id = ?", a.red, a.tema, a.tipo, a.tono, a.estructura, a.texto, r.id);
  } catch (e) {
    await run("UPDATE refs SET error = ? WHERE id = ?", errorLegible(e), r.id);
    throw e;
  }
}

const g = globalThis as unknown as { __marketorLeyendo?: Set<number> };
export const leyendoRefs = (brandId: number) => (g.__marketorLeyendo ??= new Set()).has(brandId);

/** Analiza en segundo plano las referencias pendientes de una marca. Si falla una por falta de llave, se detiene. */
export async function analizarPendientes(brandId: number, slug: string): Promise<number> {
  const enCurso = (g.__marketorLeyendo ??= new Set());
  const pendientes = await all<{ id: number; archivo: string }>("SELECT id, archivo FROM refs WHERE brand_id = ? AND analizado = 0 ORDER BY id", brandId);
  if (!pendientes.length || enCurso.has(brandId)) return pendientes.length;
  enCurso.add(brandId);
  void (async () => {
    try {
      for (const r of pendientes) await analizar(slug, r);
    } catch {
      /* el error queda guardado en la referencia */
    } finally {
      enCurso.delete(brandId);
    }
  })();
  return pendientes.length;
}

/** Referencias más útiles para redactar en una red: primero las de esa red, luego el resto. */
export async function refsPara(brandId: number, red: string, max = 6) {
  return await all<Pick<Ref, "red" | "tema" | "tipo" | "tono" | "estructura" | "texto">>(
    "SELECT red, tema, tipo, tono, estructura, texto FROM refs WHERE brand_id = ? AND analizado = 1 ORDER BY (red = ?) DESC, id DESC LIMIT ?",
    brandId, red, max,
  );
}
