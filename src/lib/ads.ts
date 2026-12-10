import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { z } from "zod";
import { all, get, insert, json, run } from "./db";
import { dataDir } from "./paths";
import { extract, type Imagen } from "./llm";
import { coloresDe, estiloDe, IDIOMAS, leerDoc, type Brand } from "./marca";
import { carpetaStock, dibujarHtml, logos, resaltar, tipografias } from "./plantillas";
import { fotoDeBanco } from "./stock";
import { leerArticulo } from "./fuentes";
import { esc } from "./text";
import { zip, type Entrada } from "./zip";
import type { Autor } from "./sesion";
import { COLUMNAS_RESPONSABLE, filtroDe, RESPONSABLE, type ConResponsable, type De } from "./responsables";

/**
 * Anuncios: assets para campañas de pago en Meta, LinkedIn y Google Display. Solo se generan aquí
 * (imágenes en los tamaños de cada plataforma y sus textos); la campaña se arma en cada plataforma.
 * Entra una base (imágenes propias, opcional) y lo que se quiere dar a conocer; salen variantes,
 * cada una con un ángulo distinto.
 */

export const OBJETIVOS = { reconocimiento: "Reconocimiento", trafico: "Tráfico al sitio", contactos: "Contactos (leads)", ventas: "Ventas" } as const;
export type Objetivo = keyof typeof OBJETIVOS;
export const PLATAFORMAS = { meta: "Meta (Facebook e Instagram)", linkedin: "LinkedIn", google: "Google Display" } as const;
export type Plataforma = keyof typeof PLATAFORMAS;

export const FORMATOS = {
  cuadrado: { ancho: 1080, alto: 1080, nombre: "Cuadrado 1080×1080" },
  vertical: { ancho: 1080, alto: 1350, nombre: "Vertical 1080×1350" },
  historia: { ancho: 1080, alto: 1920, nombre: "Historia 1080×1920" },
  horizontal: { ancho: 1200, alto: 628, nombre: "Horizontal 1200×628" },
} as const;
export type Formato = keyof typeof FORMATOS;

/** Formatos que pide cada plataforma. */
export const FORMATOS_DE: Record<Plataforma, Formato[]> = {
  meta: ["cuadrado", "vertical", "historia"],
  linkedin: ["horizontal", "cuadrado"],
  google: ["horizontal", "cuadrado"],
};
export const formatosPara = (ps: Plataforma[]) => (Object.keys(FORMATOS) as Formato[]).filter((f) => ps.some((p) => FORMATOS_DE[p].includes(f)));

/** Límites de caracteres por campo (los que recomienda cada plataforma). */
export const LIMITES = {
  meta: { texto_principal: 125, titular: 40, descripcion: 30 },
  linkedin: { texto: 150, titular: 70, descripcion: 100 },
  google: { titular: 30, titular_largo: 90, descripcion: 90, nombre_empresa: 25 },
} as const;
export const CTAS_META = ["Más información", "Contactarnos", "Solicitar presupuesto", "Registrarte", "Comprar", "Reservar", "Descargar", "Obtener oferta", "Enviar mensaje"] as const;
export const CTAS_LINKEDIN = ["Más información", "Solicitar demo", "Contactar", "Registrarse", "Descargar", "Suscribirse", "Inscribirse", "Ver más"] as const;

export const ESTILOS = { foto_fondo: "Foto de fondo", mitad: "Foto y texto", tarjeta: "Tarjeta", solo_texto: "Solo texto" } as const;

export const DisenoAd = z.object({
  estilo: z.enum(["foto_fondo", "mitad", "tarjeta", "solo_texto"]).default("foto_fondo"),
  fondo: z.enum(["oscuro", "claro", "acento"]).default("oscuro"),
  titular: z.string().trim().max(80).default(""),
  apoyo: z.string().trim().max(140).default(""),
  cta: z.string().trim().max(28).default(""),
  /** "base:<archivo>", "stock:<archivo>" o vacío. */
  foto: z.string().trim().max(200).default(""),
  busqueda: z.string().trim().max(80).default(""),
});
export type DisenoAd = z.infer<typeof DisenoAd>;

export const CopyAd = z.object({
  meta: z.object({ texto_principal: z.string().default(""), titular: z.string().default(""), descripcion: z.string().default(""), cta: z.string().default("Más información") }).default({ texto_principal: "", titular: "", descripcion: "", cta: "Más información" }),
  linkedin: z.object({ texto: z.string().default(""), titular: z.string().default(""), descripcion: z.string().default(""), cta: z.string().default("Más información") }).default({ texto: "", titular: "", descripcion: "", cta: "Más información" }),
  google: z.object({ titulares: z.array(z.string()).default([]), titular_largo: z.string().default(""), descripciones: z.array(z.string()).default([]), nombre_empresa: z.string().default("") }).default({ titulares: [], titular_largo: "", descripciones: [], nombre_empresa: "" }),
});
export type CopyAd = z.infer<typeof CopyAd>;

export type Ad = {
  id: number; brand_id: number; nombre: string; brief: string; objetivo: Objetivo; audiencia: string; oferta: string; url: string; idioma: "es" | "en";
  plataformas_json: string; base_json: string; estado: "generando" | "borrador" | "aprobado" | "fallido"; error: string | null;
  creado_por: string; creado_por_id: number | null; aprobado_por_id: number | null; aprobado_en: string | null; creado_en: string; actualizado_en: string;
  asignado_id: number | null;
  creador_nombre?: string | null; creador_foto?: string | null; aprobador_nombre?: string | null; aprobador_foto?: string | null;
} & ConResponsable;
export type Variante = { id: number; ad_id: number; orden: number; angulo: string; diseno_json: string; copy_json: string; revision_json: string | null; actualizado_en: string; version: number };

export const carpetaAd = (id: number) => path.join(dataDir(), "ads", String(id));
export const plataformasDe = (a: Pick<Ad, "plataformas_json">) => json<Plataforma[]>(a.plataformas_json, []).filter((p) => p in PLATAFORMAS);
export const baseDe = (a: Pick<Ad, "base_json">) => json<string[]>(a.base_json, []);
export const disenoDe = (v: Pick<Variante, "diseno_json">) => DisenoAd.parse(json<unknown>(v.diseno_json, {}));
export const copyDe = (v: Pick<Variante, "copy_json">) => CopyAd.parse(json<unknown>(v.copy_json, {}));
export const imagenAd = (adId: number, orden: number, f: Formato, v: string, w?: number) => `/api/archivo/ads/${adId}/v${orden}/${f}.jpg?v=${encodeURIComponent(v)}${w ? `&w=${w}` : ""}`;

const CON_PERSONAS = `SELECT a.*, uc.nombre AS creador_nombre, uc.foto AS creador_foto, ua.nombre AS aprobador_nombre, ua.foto AS aprobador_foto, ${COLUMNAS_RESPONSABLE}
  FROM ads a LEFT JOIN usuarios uc ON uc.id = a.creado_por_id LEFT JOIN usuarios ua ON ua.id = a.aprobado_por_id LEFT JOIN usuarios ur ON ur.id = ${RESPONSABLE("a")}`;
export const getAd = (id: number) => get<Ad>(`${CON_PERSONAS} WHERE a.id = ?`, id);
/** Anuncios de la marca, del más nuevo al más viejo. Con `de`, solo los que tiene esa persona (o nadie). */
export const listarAds = (brandId: number, de: De = null) => {
  const f = filtroDe(RESPONSABLE("a"), de);
  return all<Ad>(`${CON_PERSONAS} WHERE a.brand_id = ?${f.sql} ORDER BY a.id DESC`, brandId, ...f.params);
};
export const variantesDe = (adId: number) => all<Variante>("SELECT * FROM ad_variantes WHERE ad_id = ? ORDER BY orden", adId);

/* ---------- Dibujo ---------- */

function fotoArchivo(adId: number, foto: string): string | null {
  const base = foto.match(/^base:([\w.-]+)$/)?.[1];
  const stock = foto.match(/^stock:([a-z0-9-]+\.jpg)$/)?.[1];
  const f = base ? path.join(carpetaAd(adId), "base", base) : stock ? path.join(carpetaStock(), stock) : null;
  return f && fs.existsSync(f) ? pathToFileURL(f).href : null;
}

/** Tamaño del titular según su largo y el formato (u = 1% del lado corto). */
const tamTitular = (t: string, u: number, f: Formato) => {
  const n = t.replace(/\*/g, "").length;
  const k = n < 24 ? 9 : n < 40 ? 7.6 : n < 60 ? 6.4 : 5.4;
  return Math.round(u * k * (f === "historia" ? 1.05 : f === "horizontal" ? 0.92 : 1));
};

export function renderAdHtml(b: Brand, adId: number, d: DisenoAd, f: Formato): string {
  const { ancho: W, alto: H } = FORMATOS[f];
  // En el horizontal el lado corto es bajo: se escala un poco más para que el texto no se pierda.
  const u = (Math.min(W, H) / 100) * (f === "horizontal" ? 1.4 : f === "historia" ? 1.15 : 1);
  const c = coloresDe(b);
  const t = tipografias(b);
  const lg = logos(b);
  const bn = estiloDe(b).fotosBn ? "filter:grayscale(1) contrast(1.05);" : "";
  const foto = d.estilo === "solo_texto" ? null : fotoArchivo(adId, d.foto);
  const estilo = foto ? d.estilo : "solo_texto";
  const fondo = estilo === "foto_fondo" ? "oscuro" : d.fondo;
  const oscuro = fondo !== "claro";
  const src = oscuro ? lg.oscuro : (lg.claro ?? null);
  const logo = src ? `<img class="logo" src="${src}" alt="">` : `<span class="logo-txt">${esc(b.nombre)}</span>`;
  const TINTA = "#1c1c1c";
  const texto = `<div class="txt"><h1 style="font-size:${tamTitular(d.titular, u, f)}px">${resaltar(d.titular)}</h1>${d.apoyo ? `<p>${resaltar(d.apoyo)}</p>` : ""}${d.cta ? `<span class="cta">${esc(d.cta)}</span>` : ""}</div>`;
  const img = (cls: string) => (foto ? `<div class="${cls}" style="background-image:url('${foto}')"></div>` : "");
  let cuerpo: string;
  if (estilo === "foto_fondo") cuerpo = `${img("bg")}<div class="velo"></div><header>${logo}</header>${texto}`;
  else if (estilo === "mitad") cuerpo = `${img("mitad")}<div class="lado"><header>${logo}</header>${texto}</div>`;
  else if (estilo === "tarjeta") cuerpo = `<header>${logo}</header><div class="card">${img("img")}${texto}</div>`;
  else cuerpo = `<header>${logo}</header>${texto}`;
  // Historias: arriba y abajo quedan libres (ahí van la cabecera y la respuesta de la app).
  const segura = f === "historia" ? `padding:${Math.round(H * 0.13)}px ${Math.round(6 * u)}px ${Math.round(H * 0.2)}px` : `padding:${Math.round(6 * u)}px`;
  const horizontal = f === "horizontal";
  return `<!doctype html><html><head><meta charset="utf-8">${t.enlace}<style>
${t.css}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden}
.ad{position:relative;width:${W}px;height:${H}px;${segura};display:flex;flex-direction:column;overflow:hidden;font-family:${t.texto}}
.oscuro{background:${c.fondo};color:${c.texto}}
.claro{background:${c.claro};color:${TINTA}}
.acento{background:${c.acento2};color:#fff}
header{position:relative;z-index:2;display:flex;align-items:center}
.logo{height:${Math.round(6.4 * u)}px;max-width:${Math.round(40 * u)}px;object-fit:contain;object-position:left}
.acento .logo{filter:brightness(0) invert(1)}
.logo-txt{font-family:${t.titulos};font-weight:800;font-size:${Math.round(4.6 * u)}px}
.txt{position:relative;z-index:2;display:flex;flex-direction:column;align-items:flex-start;gap:${Math.round(2.4 * u)}px}
h1{font-family:${t.titulos};font-weight:700;line-height:1.08;letter-spacing:-.02em;text-wrap:balance}
mark{background:${c.acento2};color:${TINTA};padding:0 .18em;border-radius:.14em;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.claro mark{color:#fff}
.acento mark{background:${TINTA};color:#fff}
p{font-size:${Math.round(3.5 * u)}px;line-height:1.35;opacity:.9;text-wrap:pretty;max-width:${Math.round(horizontal ? 52 * u * 1.9 : 86 * u)}px}
p mark{background:none;color:inherit;font-weight:700;padding:0}
.cta{display:inline-block;margin-top:${Math.round(1.2 * u)}px;background:${c.acento2};color:#fff;font-weight:700;font-size:${Math.round(3.3 * u)}px;padding:${Math.round(1.8 * u)}px ${Math.round(4 * u)}px;border-radius:999px}
.acento .cta{background:${TINTA}}
/* foto de fondo */
.e-foto_fondo{justify-content:space-between}
.bg{position:absolute;inset:0;background-size:cover;background-position:center;${bn}}
.velo{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.35) 0%,rgba(0,0,0,.05) 30%,rgba(0,0,0,.55) 62%,rgba(0,0,0,.82) 100%)}
.e-foto_fondo{color:#fff}
.e-foto_fondo mark{color:${TINTA}}
/* foto y texto */
.e-mitad{padding:0;flex-direction:${horizontal ? "row" : "column"}}
.mitad{flex:none;${horizontal ? "width:46%;height:100%" : `width:100%;height:${f === "historia" ? 44 : 50}%`};background-size:cover;background-position:center;${bn}}
.lado{flex:1;display:flex;flex-direction:column;justify-content:${horizontal ? "space-between" : "flex-start"};gap:${Math.round(4 * u)}px;${f === "historia" ? `padding:${Math.round(5 * u)}px ${Math.round(6 * u)}px ${Math.round(H * 0.2)}px` : `padding:${Math.round(5.5 * u)}px ${Math.round(6 * u)}px`}}
/* tarjeta */
.e-tarjeta{justify-content:space-between;gap:${Math.round(3 * u)}px}
.card{background:#fff;color:${TINTA};border-radius:${Math.round(3.6 * u)}px;padding:${Math.round(4 * u)}px;box-shadow:0 ${Math.round(2 * u)}px ${Math.round(6 * u)}px rgba(0,0,0,.22);display:flex;flex-direction:${horizontal ? "row" : "column"};gap:${Math.round(3.4 * u)}px;flex:1;min-height:0}
.card .img{${horizontal ? "width:44%;height:100%" : "width:100%;flex:1;min-height:0"};border-radius:${Math.round(2.2 * u)}px;background-size:cover;background-position:center;${bn}}
.card .txt{${horizontal ? "flex:1;justify-content:center" : ""}}
.card mark{background:none;color:${c.acento2};padding:0}
/* solo texto */
.e-solo_texto{justify-content:space-between}
.e-solo_texto .txt{flex:1;justify-content:center}
</style></head><body><div class="ad e-${estilo} ${fondo} f-${f}">${cuerpo}</div></body></html>`;
}

/** Dibuja una variante en todos los formatos del anuncio. */
export async function dibujarVariante(b: Brand, ad: Ad, v: Pick<Variante, "orden" | "diseno_json">): Promise<number> {
  const d = disenoDe(v);
  const dir = path.join(carpetaAd(ad.id), `v${v.orden}`);
  const formatos = formatosPara(plataformasDe(ad));
  return dibujarHtml(formatos.map((f) => ({ html: renderAdHtml(b, ad.id, d, f), ancho: FORMATOS[f].ancho, alto: FORMATOS[f].alto, jpg: path.join(dir, `${f}.jpg`) })));
}

/* ---------- Generación con Claude ---------- */

export const corta = (s: string, n: number) => {
  const t = s.trim();
  if (t.length <= n) return t;
  const r = t.slice(0, n - 1);
  return (r.slice(0, r.lastIndexOf(" ")) || r).trimEnd() + "…";
};

const VarianteClaude = z.object({
  angulo: z.string().describe("El ángulo de esta variante en pocas palabras: beneficio, problema, prueba, urgencia…"),
  estilo: z.enum(["foto_fondo", "mitad", "tarjeta", "solo_texto"]).describe("foto_fondo: foto a todo el lienzo con el texto encima. mitad: foto en una mitad y texto en la otra. tarjeta: tarjeta blanca con foto y texto. solo_texto: tipográfico, sin foto."),
  fondo: z.enum(["oscuro", "claro", "acento"]).describe("Fondo para mitad, tarjeta y solo_texto"),
  titular: z.string().describe("Titular de la imagen, máx. 45 caracteres, con 1 a 3 palabras clave entre *asteriscos*"),
  apoyo: z.string().describe("Frase de apoyo en la imagen, máx. 90 caracteres. Puede ir vacía."),
  cta: z.string().describe("Texto del botón en la imagen, máx. 22 caracteres"),
  foto: z.string().describe("'base_1', 'base_2' o 'base_3' para usar una imagen base; 'buscar' para una foto de banco; 'ninguna' para solo_texto"),
  busqueda: z.string().describe("Con foto 'buscar': 2 a 4 palabras EN INGLÉS de una escena de trabajo que tenga que ver con el anuncio. Vacío en otro caso."),
  meta: z.object({
    texto_principal: z.string().describe("Texto principal de Meta, máx. 125 caracteres: el gancho y el beneficio"),
    titular: z.string().describe("Titular de Meta, máx. 40 caracteres"),
    descripcion: z.string().describe("Descripción de Meta, máx. 30 caracteres"),
    cta: z.enum(CTAS_META),
  }),
  linkedin: z.object({
    texto: z.string().describe("Texto introductorio de LinkedIn, máx. 150 caracteres"),
    titular: z.string().describe("Titular de LinkedIn, máx. 70 caracteres"),
    descripcion: z.string().describe("Descripción de LinkedIn, máx. 100 caracteres"),
    cta: z.enum(CTAS_LINKEDIN),
  }),
  google: z.object({
    titulares: z.array(z.string()).describe("3 a 5 titulares cortos de máx. 30 caracteres, distintos entre sí"),
    titular_largo: z.string().describe("Titular largo de máx. 90 caracteres"),
    descripciones: z.array(z.string()).describe("2 a 4 descripciones de máx. 90 caracteres"),
    nombre_empresa: z.string().describe("Nombre de la empresa, máx. 25 caracteres"),
  }),
});
type VarianteClaude = z.infer<typeof VarianteClaude>;

async function contexto(b: Brand, ad: Ad) {
  const doc = await leerDoc(b);
  const marca = [
    `Marca: ${doc.nombre}.`,
    doc.descripcion && `Qué hace: ${doc.descripcion}`,
    doc.voz && `Voz: ${doc.voz}`,
    doc.si.length && `Lo que la marca sí puede afirmar de sí misma:\n${doc.si.map((x) => `- ${x}`).join("\n")}`,
    doc.no.length && `Lo que nunca debe afirmar:\n${doc.no.map((x) => `- ${x}`).join("\n")}`,
  ].filter(Boolean).join("\n");
  const base = baseDe(ad);
  const imagenes: Imagen[] = [];
  for (const f of base.slice(0, 3)) {
    const ruta = path.join(carpetaAd(ad.id), "base", f);
    if (fs.existsSync(ruta)) imagenes.push({ tipo: "image/jpeg", base64: (await sharp(ruta, { failOn: "none" }).resize({ width: 768, height: 768, fit: "inside" }).jpeg({ quality: 80 }).toBuffer()).toString("base64") });
  }
  return { doc, marca, imagenes };
}

const REGLAS = [
  "Reglas:",
  "- Usa solo lo que la marca puede afirmar. Nada de cifras, precios, descuentos, plazos, clientes, premios ni garantías que no estén en el brief o en la oferta.",
  "- Si el brief trae una oferta, úsala tal cual; no inventes otra.",
  "- Respeta los límites de caracteres de cada campo; cuenta antes de entregar.",
  "- El llamado a la acción va acorde al objetivo (tráfico: Más información; contactos: Contactarnos o Solicitar demo; ventas: Comprar u Obtener oferta).",
  "- La imagen lleva poco texto: un titular que se lea en un segundo, una frase opcional y el botón.",
  "- Si hay imágenes base, úsalas cuando muestren lo que se anuncia; si no aportan, busca foto de banco.",
  "- Sin emojis en la imagen. En los textos, como mucho uno.",
].join("\n");

function aDatos(ad: Ad, x: VarianteClaude, base: string[], nombreMarca: string): { diseno: DisenoAd; copy: CopyAd; angulo: string } {
  const i = Number(x.foto.match(/^base_(\d)$/)?.[1] ?? 0) - 1;
  const foto = x.estilo === "solo_texto" ? "" : base[i] ? `base:${base[i]}` : x.foto === "ninguna" ? "" : "buscar";
  const diseno = DisenoAd.parse({ estilo: foto ? x.estilo : "solo_texto", fondo: x.fondo, titular: corta(x.titular, 70), apoyo: corta(x.apoyo, 130), cta: corta(x.cta, 26), foto, busqueda: foto === "buscar" ? corta(x.busqueda, 80) : "" });
  const L = LIMITES;
  const copy = CopyAd.parse({
    meta: { texto_principal: corta(x.meta.texto_principal, 300), titular: corta(x.meta.titular, L.meta.titular), descripcion: corta(x.meta.descripcion, L.meta.descripcion), cta: x.meta.cta },
    linkedin: { texto: corta(x.linkedin.texto, 600), titular: corta(x.linkedin.titular, L.linkedin.titular), descripcion: corta(x.linkedin.descripcion, L.linkedin.descripcion), cta: x.linkedin.cta },
    google: {
      titulares: x.google.titulares.map((s) => corta(s, L.google.titular)).filter(Boolean).slice(0, 5),
      titular_largo: corta(x.google.titular_largo, L.google.titular_largo),
      descripciones: x.google.descripciones.map((s) => corta(s, L.google.descripcion)).filter(Boolean).slice(0, 5),
      nombre_empresa: corta(x.google.nombre_empresa || nombreMarca, L.google.nombre_empresa),
    },
  });
  void ad;
  return { diseno, copy, angulo: corta(x.angulo, 60) };
}

async function conFoto(d: DisenoAd, semilla: number): Promise<DisenoAd> {
  if (d.foto !== "buscar") return d;
  const f = d.busqueda ? await fotoDeBanco(d.busqueda, semilla, `${d.titular.replace(/\*/g, "")} — ${d.apoyo}`) : null;
  return { ...d, foto: f ?? "", estilo: f ? d.estilo : "solo_texto" };
}

/** Genera las variantes de un anuncio: texto, fotos y todos sus formatos. */
export async function generarAd(b: Brand, adId: number, cuantas: number): Promise<number> {
  const ad = await getAd(adId);
  if (!ad) throw new Error("Anuncio no encontrado.");
  try {
    const { marca, imagenes, doc } = await contexto(b, ad);
    const articulo = ad.url ? await leerArticulo(ad.url) : "";
    const ps = plataformasDe(ad);
    const { variantes } = await extract({
      tier: "alto",
      paso: "ad_generar",
      maxTokens: 12000,
      imagenes,
      schema: z.object({ variantes: z.array(VarianteClaude) }),
      system: [`Eres el redactor creativo de publicidad digital de ${doc.nombre}. Escribes en ${IDIOMAS[ad.idioma].toLowerCase()}.`, marca, REGLAS].join("\n\n"),
      prompt: [
        `Arma ${cuantas} variantes de un anuncio, cada una con un ángulo distinto.`,
        `Qué se quiere dar a conocer: ${ad.brief}`,
        `Objetivo de la campaña: ${OBJETIVOS[ad.objetivo]}`,
        ad.audiencia && `Audiencia: ${ad.audiencia}`,
        ad.oferta && `Oferta o gancho: ${ad.oferta}`,
        ad.url && `Página de destino: ${ad.url}`,
        articulo && `Texto de la página de destino:\n"""\n${articulo.slice(0, 5000)}\n"""`,
        `Plataformas: ${ps.map((p) => PLATAFORMAS[p]).join(", ")}. Llena los textos de las tres de todos modos.`,
        imagenes.length ? `Hay ${imagenes.length} imagen(es) base, en orden (base_1, base_2…).` : "No hay imágenes base.",
      ].filter(Boolean).join("\n"),
    });
    if (!variantes.length) throw new Error("Claude no entregó variantes.");
    const base = baseDe(ad);
    await run("DELETE FROM ad_variantes WHERE ad_id = ?", adId);
    for (const [i, x] of variantes.slice(0, cuantas).entries()) {
      const { diseno, copy, angulo } = aDatos(ad, x, base, doc.nombre);
      const listo = await conFoto(diseno, adId * 10 + i);
      await insert("INSERT INTO ad_variantes (ad_id, orden, angulo, diseno_json, copy_json) VALUES (?, ?, ?, ?, ?)", adId, i + 1, angulo, JSON.stringify(listo), JSON.stringify(copy));
      await dibujarVariante(b, ad, { orden: i + 1, diseno_json: JSON.stringify(listo) });
    }
    // Revisión de calidad: corrige lo grave que tiene arreglo y deja anotado lo demás. Si falla, sigue.
    for (const [i] of variantes.slice(0, cuantas).entries()) await revisarVariante(b, adId, i + 1).catch(() => {});
    await run("UPDATE ads SET estado = 'borrador', error = NULL, actualizado_en = datetime('now') WHERE id = ?", adId);
    return variantes.length;
  } catch (e) {
    await run("UPDATE ads SET estado = 'fallido', error = ?, actualizado_en = datetime('now') WHERE id = ?", e instanceof Error ? e.message : String(e), adId);
    throw e;
  }
}

/** Rehace una variante con el comentario de una persona. Las demás no cambian. */
export async function corregirVariante(b: Brand, adId: number, orden: number, comentario: string): Promise<string> {
  const ad = await getAd(adId);
  const v = (await variantesDe(adId)).find((x) => x.orden === orden);
  if (!ad || !v) throw new Error("Esa variante ya no existe.");
  const { marca, doc } = await contexto(b, ad);
  const actual = path.join(carpetaAd(adId), `v${orden}`, `${formatosPara(plataformasDe(ad))[0]}.jpg`);
  const imagenes: Imagen[] = fs.existsSync(actual) ? [{ tipo: "image/jpeg", base64: (await sharp(actual).resize({ width: 768 }).jpeg({ quality: 80 }).toBuffer()).toString("base64") }] : [];
  const r = await extract({
    tier: "alto",
    paso: "ad_corregir",
    maxTokens: 6000,
    imagenes,
    schema: z.object({ variante: VarianteClaude, que_cambio: z.string().describe("Una frase que dice qué cambiaste") }),
    system: [`Eres el redactor creativo de publicidad digital de ${doc.nombre}. Corriges una variante de un anuncio con el comentario de una persona del equipo.`, marca, REGLAS, "Haz lo que pide el comentario. Si pide algo puntual, cambia solo eso. Si no le gustó, rehazla con otro ángulo."].join("\n\n"),
    prompt: [
      `Qué se anuncia: ${ad.brief}`,
      `Objetivo: ${OBJETIVOS[ad.objetivo]}`,
      `Variante actual (diseño): ${v.diseno_json}`,
      `Variante actual (textos): ${v.copy_json}`,
      imagenes.length ? "La imagen es como se ve hoy." : "",
      `Comentario:\n"""\n${comentario}\n"""`,
      baseDe(ad).length ? `Imágenes base disponibles: ${baseDe(ad).map((_, i) => `base_${i + 1}`).join(", ")}.` : "",
    ].filter(Boolean).join("\n\n"),
  });
  const { diseno, copy, angulo } = aDatos(ad, r.variante, baseDe(ad), doc.nombre);
  // Si la foto sigue siendo de banco y no pidieron cambiarla, se conserva la que ya estaba.
  const previo = disenoDe(v);
  const listo = diseno.foto === "buscar" && previo.foto.startsWith("stock:") && diseno.busqueda === previo.busqueda ? { ...diseno, foto: previo.foto } : await conFoto(diseno, adId * 10 + orden + Date.now() % 97);
  await run("UPDATE ad_variantes SET angulo = ?, diseno_json = ?, copy_json = ?, revision_json = NULL, actualizado_en = datetime('now') WHERE id = ?", angulo, JSON.stringify(listo), JSON.stringify(copy), v.id);
  await dibujarVariante(b, ad, { orden, diseno_json: JSON.stringify(listo) });
  await run("UPDATE ads SET actualizado_en = datetime('now') WHERE id = ?", adId);
  return r.que_cambio;
}

/* ---------- Paquete ---------- */

const csv = (filas: (string | number)[][]) =>
  "﻿" + filas.map((f) => f.map((c) => (/[",\r\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(",")).join("\r\n") + "\r\n";

export async function paqueteAd(ad: Ad): Promise<Buffer> {
  const vs = await variantesDe(ad.id);
  const fs_: Entrada[] = [];
  const filas: (string | number)[][] = [["variante", "plataforma", "campo", "texto", "caracteres", "límite"]];
  const formatos = formatosPara(plataformasDe(ad));
  for (const v of vs) {
    for (const f of formatos) {
      const ruta = path.join(carpetaAd(ad.id), `v${v.orden}`, `${f}.jpg`);
      if (fs.existsSync(ruta)) fs_.push({ nombre: `variante-${v.orden}/${f}-${FORMATOS[f].ancho}x${FORMATOS[f].alto}.jpg`, datos: fs.readFileSync(ruta) });
    }
    const c = copyDe(v);
    const fila = (p: string, campo: string, texto: string, limite: number | string) => filas.push([v.orden, p, campo, texto, texto.length, limite]);
    fila("Meta", "Texto principal", c.meta.texto_principal, LIMITES.meta.texto_principal);
    fila("Meta", "Titular", c.meta.titular, LIMITES.meta.titular);
    fila("Meta", "Descripción", c.meta.descripcion, LIMITES.meta.descripcion);
    fila("Meta", "Botón", c.meta.cta, "lista de Meta");
    fila("LinkedIn", "Texto introductorio", c.linkedin.texto, LIMITES.linkedin.texto);
    fila("LinkedIn", "Titular", c.linkedin.titular, LIMITES.linkedin.titular);
    fila("LinkedIn", "Descripción", c.linkedin.descripcion, LIMITES.linkedin.descripcion);
    fila("LinkedIn", "Botón", c.linkedin.cta, "lista de LinkedIn");
    c.google.titulares.forEach((t, i) => fila("Google", `Titular ${i + 1}`, t, LIMITES.google.titular));
    fila("Google", "Titular largo", c.google.titular_largo, LIMITES.google.titular_largo);
    c.google.descripciones.forEach((t, i) => fila("Google", `Descripción ${i + 1}`, t, LIMITES.google.descripcion));
    fila("Google", "Nombre de la empresa", c.google.nombre_empresa, LIMITES.google.nombre_empresa);
  }
  fs_.push({ nombre: "textos.csv", datos: Buffer.from(csv(filas), "utf8") });
  const leeme = [
    `Anuncio: ${ad.nombre}`,
    "",
    "Dónde va cada imagen:",
    "- cuadrado-1080x1080: Meta (feed), LinkedIn y Google Display (imagen cuadrada).",
    "- vertical-1080x1350: Meta (feed de Instagram y Facebook).",
    "- historia-1080x1920: Meta (historias y reels). Arriba y abajo quedan libres a propósito.",
    "- horizontal-1200x628: LinkedIn y Google Display (imagen horizontal).",
    "",
    "Los textos de cada plataforma están en textos.csv, con su largo y el límite recomendado.",
  ].join("\n");
  fs_.push({ nombre: "LEEME.txt", datos: Buffer.from(leeme, "utf8") });
  return zip(fs_);
}

/** Copia una imagen base subida a la carpeta del anuncio (como JPEG). Devuelve el nombre guardado. */
export async function guardarBase(adId: number, i: number, datos: Buffer): Promise<string> {
  const dir = path.join(carpetaAd(adId), "base");
  fs.mkdirSync(dir, { recursive: true });
  const nombre = `${i + 1}.jpg`;
  await sharp(datos, { failOn: "none" }).rotate().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 88 }).toFile(path.join(dir, nombre));
  return nombre;
}

export async function crearAd(b: Brand, datos: { nombre: string; brief: string; objetivo: Objetivo; audiencia: string; oferta: string; url: string; idioma: "es" | "en"; plataformas: Plataforma[] }, quien: Autor, asignado: number | null = null): Promise<number> {
  return insert(
    "INSERT INTO ads (brand_id, nombre, brief, objetivo, audiencia, oferta, url, idioma, plataformas_json, creado_por, creado_por_id, asignado_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    b.id, datos.nombre, datos.brief, datos.objetivo, datos.audiencia, datos.oferta, datos.url, datos.idioma, JSON.stringify(datos.plataformas), quien.nombre, quien.id, asignado,
  );
}

export function borrarAd(id: number) {
  fs.rmSync(carpetaAd(id), { recursive: true, force: true });
  return run("DELETE FROM ads WHERE id = ?", id);
}

/* ---------- Revisión de calidad ---------- */

export type RevisionAd = { calificacion: number; resumen: string; observaciones: { gravedad: "menor" | "grave"; texto: string }[]; corregida: boolean; fecha: string; error?: string };
export const revisionAdDe = (v: Pick<Variante, "revision_json">) => json<RevisionAd | null>(v.revision_json, null);

const DictamenAd = z.object({
  calificacion: z.number().describe("Del 1 al 10: qué tan lista está la variante para salir en una campaña"),
  resumen: z.string().describe("Una frase con el veredicto"),
  observaciones: z.array(z.object({ gravedad: z.enum(["menor", "grave"]), texto: z.string().describe("Un problema concreto, en una frase") })),
  titular_corregido: z.string().describe("Solo si el titular de la imagen no se lee, no cabe, tiene una errata o promete algo que no se puede: el titular corregido, máx. 45 caracteres, con *asteriscos*. Vacío si está bien."),
  apoyo_corregido: z.string().describe("Igual para la frase de apoyo de la imagen. Vacío si está bien."),
  nueva_busqueda: z.string().describe("Solo si la foto no va con el anuncio o trae texto legible: 2 a 4 palabras EN INGLÉS para buscar otra. Vacío si está bien o no hay foto de banco."),
});

const CRITERIOS_ADS = [
  "Revisa cada imagen como la vería alguien que hace scroll:",
  "1. Se lee en un segundo: titular corto, buen contraste, nada cortado ni encimado, el botón visible.",
  "2. Marca: el logo se ve completo.",
  "3. En la historia (1080×1920), arriba y abajo quedan libres: ningún texto en el 13% superior ni en el 20% inferior.",
  "4. En el horizontal (1200×628) el texto se lee aunque la imagen se vea chica.",
  "5. La foto tiene que ver con lo que se anuncia y no trae texto legible que distraiga.",
  "6. Textos: sin erratas, sin cifras, precios, plazos, clientes ni garantías que no estén en el brief; el botón va con el objetivo.",
  "'grave' es lo que impediría usar el anuncio. 'menor' es mejorable.",
].join("\n");

/** Revisa una variante mirando sus imágenes; si hay algo grave que se arregla solo, lo corrige una vez. */
export async function revisarVariante(b: Brand, adId: number, orden: number, corregir = true): Promise<RevisionAd> {
  const ad = await getAd(adId);
  const v = (await variantesDe(adId)).find((x) => x.orden === orden);
  if (!ad || !v) throw new Error("Esa variante ya no existe.");
  const formatos = formatosPara(plataformasDe(ad));
  const doc = await leerDoc(b);
  const ver = async (dis: DisenoAd) => {
    const imagenes: Imagen[] = [];
    for (const f of formatos) {
      const ruta = path.join(carpetaAd(adId), `v${orden}`, `${f}.jpg`);
      if (fs.existsSync(ruta)) imagenes.push({ tipo: "image/jpeg", base64: (await sharp(ruta).resize({ width: 640, height: 640, fit: "inside" }).jpeg({ quality: 78 }).toBuffer()).toString("base64") });
    }
    return extract({
      tier: "medio",
      paso: "ad_revisar",
      maxTokens: 3000,
      imagenes,
      schema: DictamenAd,
      system: [`Revisas la calidad de los anuncios de ${doc.nombre} antes de que salgan en una campaña. Eres exigente y concreto.`, doc.no.length ? `La marca nunca debe afirmar:\n${doc.no.map((x) => `- ${x}`).join("\n")}` : "", CRITERIOS_ADS, "Responde en español."].filter(Boolean).join("\n\n"),
      prompt: [
        `Imágenes de la variante, en este orden: ${formatos.map((f) => FORMATOS[f].nombre).join(", ")}.`,
        `Qué se anuncia: ${ad.brief}${ad.oferta ? `\nOferta: ${ad.oferta}` : ""}\nObjetivo: ${OBJETIVOS[ad.objetivo]}`,
        `Diseño: ${JSON.stringify(dis)}`,
        `Textos por plataforma: ${v.copy_json}`,
      ].join("\n\n"),
    });
  };
  try {
    let d = disenoDe(v);
    let x = await ver(d);
    let corregida = false;
    if (corregir && x.observaciones.some((o) => o.gravedad === "grave") && (x.titular_corregido.trim() || x.apoyo_corregido.trim() || x.nueva_busqueda.trim())) {
      const n: DisenoAd = { ...d };
      if (x.titular_corregido.trim()) n.titular = corta(x.titular_corregido, 70);
      if (x.apoyo_corregido.trim()) n.apoyo = corta(x.apoyo_corregido, 130);
      if (x.nueva_busqueda.trim() && !n.foto.startsWith("base:") && n.estilo !== "solo_texto") {
        n.foto = "buscar";
        n.busqueda = corta(x.nueva_busqueda, 80);
      }
      d = await conFoto(n, adId * 100 + orden + 7);
      await run("UPDATE ad_variantes SET diseno_json = ?, actualizado_en = datetime('now') WHERE id = ?", JSON.stringify(d), v.id);
      await dibujarVariante(b, ad, { orden, diseno_json: JSON.stringify(d) });
      x = await ver(d);
      corregida = true;
    }
    const r: RevisionAd = { calificacion: Math.max(1, Math.min(10, Math.round(x.calificacion))), resumen: x.resumen, observaciones: x.observaciones, corregida, fecha: new Date().toISOString() };
    await run("UPDATE ad_variantes SET revision_json = ? WHERE id = ?", JSON.stringify(r), v.id);
    return r;
  } catch (e) {
    const r: RevisionAd = { calificacion: 0, resumen: "", observaciones: [], corregida: false, fecha: new Date().toISOString(), error: e instanceof Error ? e.message : String(e) };
    await run("UPDATE ad_variantes SET revision_json = ? WHERE id = ?", JSON.stringify(r), v.id);
    return r;
  }
}
