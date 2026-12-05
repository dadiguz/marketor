import fs from "node:fs";
import path from "node:path";
import { all, get, run } from "./db";
import { carpetaPost } from "./paths";
import { diaIso, hoy, sumar } from "./fechas";
import { REDES, redesDe, type Red, type Brand } from "./marca";
import { disenoDe, generarImagenes, type Diseno } from "./plantillas";
import { zip, type Entrada } from "./zip";

export type Post = {
  id: number; brand_id: number; topic_id: number | null; red: Red; idioma: "es" | "en"; tipo: string; pillar_id: number | null;
  titulo: string; copy: string; diseno_json: string; imagenes: number;
  estado: "generando" | "borrador" | "aprobado" | "publicado" | "fallido";
  fecha: string | null; hora: string | null; publicado_en: string | null; error: string | null;
  creado_por: string; aprobado_por: string | null; creado_en: string; actualizado_en: string;
  enlace: string | null; publicado_por: string | null; intento_en: string | null; revision_json: string | null;
  /** Con valor, el post es parte de una semana propuesta que nadie ha aceptado: no sale en listas ni calendario. */
  propuesta_id: number | null;
  /** 1 = "mete gol": el texto conecta el tema con lo que hace la marca. */
  gol: number;
};

/** Estado en palabras: un post aprobado con fecha está "Agendado". */
export function estadoDe(p: Pick<Post, "estado" | "fecha">): { clave: string; label: string; tone: "neutral" | "ok" | "bad" | "warn" | "accent" } {
  if (p.estado === "generando") return { clave: "generando", label: "Generando", tone: "accent" };
  if (p.estado === "borrador") return { clave: "borrador", label: "Borrador", tone: "warn" };
  if (p.estado === "publicado") return { clave: "publicado", label: "Publicado", tone: "ok" };
  if (p.estado === "fallido") return { clave: "fallido", label: "Falló", tone: "bad" };
  return p.fecha ? { clave: "agendado", label: "Agendado", tone: "accent" } : { clave: "aprobado", label: "Aprobado sin fecha", tone: "neutral" };
}

export const getPost = async (id: number) => await get<Post>("SELECT * FROM posts WHERE id = ?", id);
export const listarPosts = async (brandId: number) => await all<Post>("SELECT * FROM posts WHERE brand_id = ? AND propuesta_id IS NULL ORDER BY (fecha IS NULL), fecha, hora, id", brandId);
export const postsEntre = async (brandId: number, desde: string, hasta: string) =>
  await all<Post>("SELECT * FROM posts WHERE brand_id = ? AND propuesta_id IS NULL AND fecha BETWEEN ? AND ? ORDER BY fecha, hora, id", brandId, desde, hasta);

/** Próximo día de la cadencia de esa red (a partir de mañana) que todavía no tiene post. */
export async function siguienteHueco(brandId: number, red: Red): Promise<{ fecha: string; hora: string; }|null> {
  const cfg = (await redesDe(brandId)).find((r) => r.red === red);
  if (!cfg || !cfg.dias.length) return null;
  const ocupados = new Set((await all<{ fecha: string; }>("SELECT fecha FROM posts WHERE brand_id = ? AND red = ? AND fecha >= ? AND estado <> 'fallido'",brandId,red,hoy())).map((r) => r.fecha));
  for (let i = 1; i <= 90; i++) {
    const f = sumar(hoy(), i);
    if (cfg.dias.includes(diaIso(f)) && !ocupados.has(f)) return { fecha: f, hora: cfg.hora };
  }
  return null;
}

/** Días de los próximos `dias` en que tocaba publicar según la cadencia y no hay post. */
export async function huecos(brandId: number, dias = 7): Promise<{ fecha: string; red: Red; }[]> {
  const out: { fecha: string; red: Red }[] = [];
  const posts = (await postsEntre(brandId,hoy(),sumar(hoy(),dias))).filter((p) => p.estado !== "fallido");
  for (const cfg of (await redesDe(brandId)).filter((r) => r.activa)) {
    for (let i = 0; i <= dias; i++) {
      const f = sumar(hoy(), i);
      if (cfg.dias.includes(diaIso(f)) && !posts.some((p) => p.red === cfg.red && p.fecha === f)) out.push({ fecha: f, red: cfg.red });
    }
  }
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/** Vuelve a generar las imágenes de un post con su diseño actual. */
export async function renderizar(postId: number, b: Brand, d?: Diseno): Promise<number> {
  const p = await getPost(postId);
  if (!p) throw new Error("Post no encontrado.");
  const n = await generarImagenes(postId, b, d ?? disenoDe(p.diseno_json));
  await run("UPDATE posts SET imagenes = ?, actualizado_en = datetime('now') WHERE id = ?", n, postId);
  return n;
}

export async function borrarPost(id: number) {
  await run("DELETE FROM posts WHERE id = ?", id);
  fs.rmSync(carpetaPost(id), { recursive: true, force: true });
}

/** Paquete para publicar a mano: las imágenes, el PDF del carrusel y el texto. */
export function paquete(p: Post): Buffer {
  const dir = carpetaPost(p.id);
  const entradas: Entrada[] = [{ nombre: "texto.txt", datos: Buffer.from(p.copy + "\n", "utf8") }];
  for (let i = 1; i <= p.imagenes; i++) {
    const f = path.join(dir, `${i}.jpg`);
    if (fs.existsSync(f)) entradas.push({ nombre: `${String(i).padStart(2, "0")}.jpg`, datos: fs.readFileSync(f) });
  }
  const pdf = path.join(dir, "carrusel.pdf");
  if (fs.existsSync(pdf)) entradas.push({ nombre: "carrusel.pdf", datos: fs.readFileSync(pdf) });
  entradas.push({
    nombre: "LEEME.txt",
    datos: Buffer.from(
      `Post para ${REDES[p.red]}${p.fecha ? `, programado para ${p.fecha} ${p.hora ?? ""}` : ""}.\n\n` +
        "texto.txt: el texto del post, listo para pegar.\n" +
        "01.jpg, 02.jpg…: las imágenes en orden.\n" +
        (fs.existsSync(pdf) ? "carrusel.pdf: en LinkedIn, súbelo como documento para que se vea como carrusel.\n" : ""),
      "utf8",
    ),
  });
  return zip(entradas);
}
