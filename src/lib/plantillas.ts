import { avance } from "./avance";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { z } from "zod";
import { carpetaMarca, carpetaPost, dataDir } from "./paths";
import { archivosDe, coloresDe, estiloDe, type Brand } from "./marca";
import { esc } from "./text";

/**
 * Assets de un post: láminas HTML con la marca (colores, tipografías, logo y fotos) que Chrome convierte en
 * imágenes de 1080×1350 (formato 4:5, válido en Instagram, Facebook y LinkedIn). Un post es una lámina o
 * varias (carrusel). Las imágenes salen en JPEG porque Instagram no acepta PNG; los carruseles también
 * salen en PDF, que es como LinkedIn publica un carrusel orgánico.
 * Claude no dibuja: elige el tipo de cada lámina y escribe su texto; el diseño lo ponen estas plantillas.
 */
const run = promisify(execFile);
export const ANCHO = 1080;
export const ALTO = 1350;

export const TIPOS_LAMINA = {
  portada: "Portada: titular grande",
  puntos: "Puntos: título y lista",
  numerada: "Paso numerado",
  tarjeta: "Tarjeta con foto y lista",
  lista: "Lista de verificación",
  comparacion: "Comparación en dos columnas",
  frase: "Frase de cierre con llamado",
  diagrama: "Diagrama: ciclo, flujo o capas",
} as const;
export type TipoLamina = keyof typeof TIPOS_LAMINA;
export const FONDOS = { oscuro: "Oscuro", claro: "Claro", acento: "Color de la marca" } as const;
/** Tipos de lámina que pueden llevar foto. */
export const CON_FOTO: TipoLamina[] = ["portada", "puntos", "numerada", "tarjeta", "frase"];
export const MAX_LAMINAS = 10;

export const LaminaSchema = z.object({
  tipo: z.enum(["portada", "puntos", "numerada", "tarjeta", "lista", "comparacion", "frase", "diagrama"]).default("portada"),
  fondo: z.enum(["oscuro", "claro", "acento"]).default("oscuro"),
  /** Las palabras entre *asteriscos* van resaltadas. */
  titulo: z.string().trim().max(180).default(""),
  /** portada/puntos/numerada/tarjeta: texto de apoyo. frase: el llamado. comparacion: "Título A | Título B". */
  texto: z.string().trim().max(420).default(""),
  /** Lista. En comparacion cada punto es "izquierda | derecha". */
  puntos: z.array(z.string().trim().min(1).max(170)).max(7).default([]),
  /** Archivo de las fotos de la marca, "stock:<archivo>" (foto de banco ya descargada), "buscar" o vacío. */
  foto: z.string().trim().max(200).default(""),
  /** Qué buscar en el banco de fotos (en inglés). */
  busqueda: z.string().trim().max(80).default(""),
  /** Solo en 'diagrama': qué forma tiene. Cada punto es un elemento: "Nombre | detalle". */
  forma: z.enum(["ciclo", "flujo", "capas", "sistema"]).default("flujo"),
  /** Solo en la forma 'sistema': cajas en una cuadrícula y flechas entre ellas (por número de caja, desde 1). */
  nodos: z.array(z.object({ texto: z.string().trim().max(40), col: z.number().int().min(1).max(4), fila: z.number().int().min(1).max(5), color: z.enum(["amarillo", "azul", "verde", "rosa", "naranja", "morado", "blanco"]).default("amarillo") })).max(10).default([]),
  flechas: z.array(z.object({ de: z.number().int().min(1), a: z.number().int().min(1), texto: z.string().trim().max(12).default("") })).max(14).default([]),
  /** Formato anterior de 'diagrama': dibujo libre en SVG. Solo se usa si la lámina no tiene puntos. */
  svg: z.string().max(24000).default(""),
});

/**
 * Deja del SVG solo figuras y texto: sin scripts, estilos, imágenes, enlaces ni nada que cargue algo
 * de fuera. Un post puede venir de un respaldo importado, así que se limpia siempre al dibujar.
 */
const SVG_OK = new Set(["svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan", "defs", "marker", "lineargradient", "radialgradient", "stop", "title"]);
export function limpiarSvg(s: string): string {
  const m = s.match(/<svg[\s\S]*<\/svg>/i);
  if (!m) return "";
  return m[0]
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|foreignObject|iframe|object|embed)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?([a-zA-Z][\w:-]*)\b[^>]*>/g, (tag, nombre: string) => (SVG_OK.has(nombre.toLowerCase()) ? tag : ""))
    .replace(/\s(on\w+|href|xlink:href|src|style)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/url\(\s*(?!["']?#)[^)]*\)/gi, "none");
}
export type Lamina = z.infer<typeof LaminaSchema>;

export const DisenoSchema = z.object({
  etiqueta: z.string().trim().max(60).default(""),
  laminas: z.array(LaminaSchema).min(1).max(MAX_LAMINAS).default([LaminaSchema.parse({})]),
});
export type Diseno = z.infer<typeof DisenoSchema>;

/** Lee el diseño guardado. Convierte el formato anterior (una plantilla por post) al de láminas. */
export function disenoDe(json: string): Diseno {
  try {
    const raw = JSON.parse(json) as Record<string, unknown>;
    if (typeof raw.plantilla === "string") {
      const s = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : "");
      const fondo = raw.plantilla === "claro" ? "claro" : "oscuro";
      const viejas = Array.isArray(raw.laminas) ? (raw.laminas as { titulo?: string; texto?: string }[]) : [];
      const laminas: unknown[] = [{ tipo: "portada", fondo, titulo: s("titular"), texto: s("cuerpo"), foto: raw.plantilla === "foto" ? s("foto") : "" }];
      if (raw.plantilla === "carrusel") {
        viejas.forEach((l, i) => laminas.push({ tipo: "puntos", fondo: i % 2 ? "oscuro" : "claro", titulo: l.titulo ?? "", texto: l.texto ?? "" }));
        if (s("cierre")) laminas.push({ tipo: "frase", fondo: "oscuro", titulo: s("cierre") });
      }
      return DisenoSchema.parse({ etiqueta: s("etiqueta"), laminas });
    }
    return DisenoSchema.parse(raw);
  } catch {
    return DisenoSchema.parse({});
  }
}
export const cuantas = (d: Diseno) => d.laminas.length;

/* ---------- Marca: logo, fotos y tipografías ---------- */

const PESOS: [RegExp, number][] = [[/extrabold|black|heavy/i, 800], [/semibold|demi/i, 600], [/bold/i, 700], [/medium/i, 500], [/light/i, 300], [/regular|normal|book/i, 400]];
const familia = (archivo: string) => archivo.replace(/\.[a-z0-9]+$/i, "").split(/[-_]/)[0].replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

export function tipografias(b: Brand): { css: string; enlace: string; titulos: string; texto: string } {
  const dir = carpetaMarca(b.slug, "fuentes");
  const caras = archivosDe(b.slug, "fuentes").map((f) => {
    const peso = PESOS.find(([re]) => re.test(f))?.[1];
    const fam = familia(f);
    return { fam, css: `@font-face{font-family:"${fam}";src:url("${pathToFileURL(path.join(dir, f)).href}");font-weight:${peso ?? "100 900"};font-display:block}` };
  });
  const igual = (a: string, n: string) => a.replace(/\s/g, "") === n.toLowerCase().replace(/\s/g, "");
  const local = (n: string) => caras.find((c) => igual(c.fam, n));
  // Lo que no esté en la carpeta de fuentes se pide a Google Fonts (sin conexión se usa la tipografía del sistema).
  const deGoogle = [...new Set([b.fuente_titulos, b.fuente_texto].filter((n) => n && !local(n)))];
  const enlace = deGoogle.length
    ? `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${deGoogle.map((n) => `family=${encodeURIComponent(n).replace(/%20/g, "+")}:wght@400;500;600;700;800`).join("&")}&display=block">`
    : "";
  const pila = (n: string) => `${n ? `"${local(n)?.fam ?? n}", ` : ""}-apple-system, "Helvetica Neue", Inter, "Liberation Sans", Arial, sans-serif`;
  return { css: caras.map((c) => c.css).join("\n"), enlace, titulos: pila(b.fuente_titulos), texto: pila(b.fuente_texto || b.fuente_titulos) };
}

/** logo.* (para fondo oscuro), logo-claro.* (para fondo claro) e isotipo.*; lo que falte se sustituye por el nombre. */
export function logos(b: Brand) {
  const dir = carpetaMarca(b.slug, "logos");
  const fs_ = archivosDe(b.slug, "logos");
  const url = (base: string) => {
    const f = fs_.find((x) => x.replace(/\.[a-z0-9]+$/i, "") === base);
    return f ? pathToFileURL(path.join(dir, f)).href : null;
  };
  return { oscuro: url("logo"), claro: url("logo-claro"), isotipo: url("isotipo") };
}

/* ---------- Diagrama de sistema: cajas y flechas ---------- */

/** Lo que entregó Claude, dentro de los límites de la cuadrícula. */
export function grafoDe(l: { nodos: { texto: string; col: number; fila: number; color: Lamina["nodos"][number]["color"] }[]; flechas: { de: number; a: number; texto: string }[] }): Pick<Lamina, "nodos" | "flechas"> {
  const ent = (v: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(v) || min));
  const nodos = l.nodos.filter((n) => n.texto.trim()).slice(0, 10).map((n) => ({ texto: n.texto.trim().slice(0, 40), col: ent(n.col, 1, 4), fila: ent(n.fila, 1, 5), color: n.color }));
  const flechas = l.flechas.map((f) => ({ de: Math.round(f.de), a: Math.round(f.a), texto: f.texto.trim().slice(0, 12) })).filter((f) => f.de >= 1 && f.a >= 1 && f.de <= nodos.length && f.a <= nodos.length && f.de !== f.a).slice(0, 14);
  return { nodos, flechas };
}


const COLORES_CAJA = { amarillo: "#FFE35A", azul: "#A9C8FF", verde: "#86E3A0", rosa: "#FFB0BF", naranja: "#FFBE7A", morado: "#CDB8FF", blanco: "#FFFFFF" } as const;

/** Parte un texto en renglones de `max` caracteres, tres como mucho. */
function renglones(s: string, max: number): string[] {
  const out: string[] = [];
  for (const w of s.split(/\s+/).filter(Boolean)) {
    if (out.length && (out[out.length - 1] + " " + w).length <= max) out[out.length - 1] += " " + w;
    else out.push(w);
  }
  return out.slice(0, 3);
}

/**
 * Dibuja las cajas en su cuadrícula y las flechas con trazos rectos y codos. Claude solo dice en qué
 * columna y fila va cada caja y qué se conecta con qué; las medidas las pone el código.
 */
function sistema(l: Lamina, id: string, vivo: boolean): string {
  const cols = Math.max(...l.nodos.map((n) => n.col));
  const filas = Math.max(...l.nodos.map((n) => n.fila));
  const W = 920, M = 40, BH = 108;
  const hueco = filas >= 5 ? 66 : 84;
  const celda = (W - M * 2) / cols;
  // Las cajas dejan un tercio de la celda libre: ahí caben la flecha y su etiqueta.
  const BW = Math.min(celda * 0.66, 264);
  const H = M * 2 + filas * BH + (filas - 1) * hueco;
  const pos = l.nodos.map((n) => ({ ...n, x: M + celda * (n.col - 0.5), y: M + BH / 2 + (n.fila - 1) * (BH + hueco) }));
  const hay = (col: number, fila: number) => pos.some((n) => n.col === col && n.fila === fila);
  const letra = cols >= 4 ? 19 : cols === 3 ? 21 : 23;
  const porRenglon = Math.floor((BW - 20) / (letra * 0.61));

  const flechas = l.flechas
    .filter((f) => pos[f.de - 1] && pos[f.a - 1] && f.de !== f.a)
    .map((f) => {
      const a = pos[f.de - 1], b = pos[f.a - 1];
      const dx = b.col - a.col, dy = b.fila - a.fila;
      // Si también hay flecha de regreso, las dos se separan para no encimarse.
      const doble = l.flechas.some((g) => g.de === f.a && g.a === f.de) ? 15 : 0;
      let p: [number, number][];
      if (dy === 0) {
        const libre = Math.abs(dx) === 1 || !Array.from({ length: Math.abs(dx) - 1 }, (_, k) => a.col + Math.sign(dx) * (k + 1)).some((c) => hay(c, a.fila));
        if (libre) {
          const y = a.y + (dx > 0 ? -doble : doble);
          p = [[a.x + (Math.sign(dx) * BW) / 2, y], [b.x - (Math.sign(dx) * BW) / 2, y]];
        } else {
          const y = a.y - BH / 2 - hueco / 2;
          p = [[a.x, a.y - BH / 2], [a.x, y], [b.x, y], [b.x, b.y - BH / 2]];
        }
      } else if (dx === 0) {
        const x = a.x + (dy > 0 ? -doble : doble);
        p = [[x, a.y + (Math.sign(dy) * BH) / 2], [x, b.y - (Math.sign(dy) * BH) / 2]];
      } else {
        const s = Math.sign(dy);
        const y = b.y - s * (BH / 2 + hueco / 2);
        p = [[a.x, a.y + (s * BH) / 2], [a.x, y], [b.x, y], [b.x, b.y - (s * BH) / 2]];
      }
      // La etiqueta va a la mitad del tramo más largo.
      let mejor = 0;
      for (let k = 1; k < p.length - 1; k++) if (Math.hypot(p[k + 1][0] - p[k][0], p[k + 1][1] - p[k][1]) > Math.hypot(p[mejor + 1][0] - p[mejor][0], p[mejor + 1][1] - p[mejor][1])) mejor = k;
      const [q, r] = [p[mejor], p[mejor + 1]];
      const horizontal = q[1] === r[1];
      const rotulo = f.texto
        ? `<text class="rot" x="${(q[0] + r[0]) / 2 + (horizontal ? 0 : 12)}" y="${(q[1] + r[1]) / 2 + (horizontal ? (doble && p.length === 2 && dx < 0 ? 24 : -10) : 6)}" text-anchor="${horizontal ? "middle" : "start"}">${esc(f.texto)}</text>`
        : "";
      return `<polyline points="${p.map((x) => x.map((v) => v.toFixed(1)).join(",")).join(" ")}" marker-end="url(#${id})"/>${rotulo}`;
    })
    .join("");

  const cajas = pos
    .map((n) => {
      const rs = renglones(n.texto, porRenglon);
      const y0 = n.y - ((rs.length - 1) * (letra + 5)) / 2 + letra * 0.35;
      return `<rect x="${(n.x - BW / 2).toFixed(1)}" y="${n.y - BH / 2}" width="${BW.toFixed(1)}" height="${BH}" rx="16" fill="${COLORES_CAJA[n.color]}"/>${rs.map((t, k) => `<text class="caja" x="${n.x.toFixed(1)}" y="${(y0 + k * (letra + 5)).toFixed(1)}" font-size="${letra}">${esc(t)}</text>`).join("")}`;
    })
    .join("");

  return `<div class="sis ${vivo ? "vivo" : "sobrio"}"><svg viewBox="0 0 ${W} ${H}"><defs><marker id="${id}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse"><path d="M0,0.8 L9,5 L0,9.2 Z"/></marker></defs><g class="fl">${flechas}</g><g class="cj">${cajas}</g></svg></div>`;
}

export const carpetaStock = () => {
  const dir = path.join(dataDir(), "stock");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};

/** Dirección de archivo de la foto de una lámina, o null si no tiene o ya no existe. */
function fotoDe(b: Brand, l: Lamina): string | null {
  if (!l.foto || !CON_FOTO.includes(l.tipo)) return null;
  const stock = l.foto.match(/^stock:([a-z0-9-]+\.jpg)$/)?.[1];
  const f = stock ? path.join(carpetaStock(), stock) : archivosDe(b.slug, "fotos").includes(l.foto) ? path.join(carpetaMarca(b.slug, "fotos"), l.foto) : null;
  return f && fs.existsSync(f) ? pathToFileURL(f).href : null;
}

/* ---------- HTML ---------- */

export const resaltar = (s: string) => esc(s).replace(/\*([^*]+)\*/g, "<mark>$1</mark>");
const tam = (s: string, escala = 1) => {
  const n = s.replace(/\*/g, "").length;
  return Math.round((n < 26 ? 122 : n < 44 ? 104 : n < 70 ? 88 : n < 110 ? 74 : 62) * escala);
};
const dominio = (sitio: string) => sitio.replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, "");
const lista = (xs: string[]) => (xs.length ? `<ul>${xs.map((x) => `<li>${resaltar(x)}</li>`).join("")}</ul>` : "");
const partir = (s: string): [string, string] => {
  const i = s.indexOf("|");
  return i < 0 ? [s.trim(), ""] : [s.slice(0, i).trim(), s.slice(i + 1).trim()];
};

export function renderHtml(b: Brand, d: Diseno): string {
  const c = coloresDe(b);
  const t = tipografias(b);
  const lg = logos(b);
  const estilo = estiloDe(b);
  const bn = estilo.fotosBn ? "filter:grayscale(1) contrast(1.05);" : "";
  const total = d.laminas.length;
  let paso = 0;

  const lamina = (l: Lamina, i: number): string => {
    const foto = fotoDe(b, l);
    const oscuro = l.fondo !== "claro";
    const src = oscuro ? lg.oscuro : (lg.claro ?? null);
    const marca = src ? `<img class="logo" src="${src}" alt="">` : `<span class="logo-txt">${lg.isotipo ? `<img src="${lg.isotipo}" alt="">` : ""}${esc(b.nombre)}</span>`;
    const cabeza = `<header>${marca}${d.etiqueta && l.tipo !== "tarjeta" ? `<span class="tag">${esc(d.etiqueta)}</span>` : ""}</header>`;
    const dom = dominio(b.sitio);
    // La flecha es un dibujo, no una letra: una letra queda descentrada según la tipografía.
    const flecha = '<i class="flecha"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16M13 5l7 7-7 7"/></svg></i>';
    const pie = `<footer>${dom ? `<span class="dom">${esc(dom)}</span>` : "<span></span>"}${total > 1 ? `<span class="pag">${i + 1} / ${total}${i < total - 1 ? flecha : ""}</span>` : ""}</footer>`;
    const img = (cls: string) => (foto ? `<div class="${cls}" style="background-image:url('${foto}')"></div>` : "");
    let clases = `l ${l.fondo} t-${l.tipo}`;
    let cuerpo = "";

    if (l.tipo === "puntos") {
      const lado = i % 2 ? "izq" : "der";
      if (foto) clases += ` split ${lado}`;
      cuerpo = `${img("mitad")}<div class="centro"><h2 style="font-size:${tam(l.titulo, foto ? 0.62 : 0.78)}px">${resaltar(l.titulo)}</h2>${l.texto ? `<p>${resaltar(l.texto)}</p>` : ""}${lista(l.puntos)}</div>`;
    } else if (l.tipo === "numerada") {
      paso++;
      cuerpo = `<div class="centro">${img("tira")}<div class="fila"><span class="num">${paso}</span><h2 style="font-size:${tam(l.titulo, 0.6)}px">${resaltar(l.titulo)}</h2></div>${l.texto ? `<p>${resaltar(l.texto)}</p>` : ""}${lista(l.puntos)}</div>`;
    } else if (l.tipo === "tarjeta") {
      cuerpo = `${img("bg")}<div class="centro"><div class="card">${d.etiqueta ? `<span class="chip">${esc(d.etiqueta)}</span>` : ""}${img("img")}<h2>${resaltar(l.titulo)}</h2>${l.texto ? `<p>${resaltar(l.texto)}</p>` : ""}${lista(l.puntos)}</div></div>`;
    } else if (l.tipo === "lista") {
      cuerpo = `<div class="centro"><h2 style="font-size:${tam(l.titulo, 0.7)}px">${resaltar(l.titulo)}</h2>${l.texto ? `<p>${resaltar(l.texto)}</p>` : ""}<div class="filas">${l.puntos.map((x) => `<div><i class="si"></i><span>${resaltar(x)}</span></div>`).join("")}</div></div>`;
    } else if (l.tipo === "comparacion") {
      const [a, z] = partir(l.texto);
      const col = (titulo: string, k: 0 | 1, cls: string) =>
        `<div class="col ${cls}"><b>${esc(titulo)}</b>${l.puntos.map((x) => `<span>${resaltar(partir(x)[k])}</span>`).join("")}</div>`;
      cuerpo = `<div class="centro"><h2 style="font-size:${tam(l.titulo, 0.66)}px">${resaltar(l.titulo)}</h2><div class="cols">${col(a, 0, "a")}${col(z, 1, "z")}</div></div>`;
    } else if (l.tipo === "diagrama") {
      const h2 = `<h2 style="font-size:${tam(l.titulo, 0.6)}px">${resaltar(l.titulo)}</h2>`;
      const nodos = l.puntos.map(partir).slice(0, 5);
      if (l.forma === "sistema" && l.nodos.length) {
        cuerpo = `<div class="centro">${h2}${sistema(l, `fl${i}`, estilo.diagramasVivos)}${l.texto ? `<p>${resaltar(l.texto)}</p>` : ""}</div>`;
      } else if (!nodos.length) {
        const dib = limpiarSvg(l.svg);
        cuerpo = `<div class="centro">${h2}${dib ? `<div class="dib">${dib}</div>` : ""}${l.texto ? `<p>${resaltar(l.texto)}</p>` : ""}</div>`;
      } else if (l.forma === "ciclo") {
        // Las tarjetas van sobre una elipse; la geometría la calcula el código para que todo quede alineado.
        const n = nodos.length;
        const [cx, cy, rx, ry] = [460, 330, n === 3 ? 260 : n === 5 ? 305 : 268, n === 3 ? 235 : 255];
        const en = (g: number) => [cx + rx * Math.cos(g), cy + ry * Math.sin(g)];
        const ang = (k: number) => -Math.PI / 2 + (k * 2 * Math.PI) / n;
        const puntas = nodos.map((_, k) => {
          const g = ang(k + 0.5);
          const [x, y] = en(g);
          const giro = (Math.atan2(ry * Math.cos(g), -rx * Math.sin(g)) * 180) / Math.PI;
          return `<path d="M-13,-11 L0,0 L-13,11" transform="translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${giro.toFixed(1)})"/>`;
        }).join("");
        const cartas = nodos.map(([a], k) => {
          const [x, y] = en(ang(k));
          return `<div class="nodo" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px"><i>${k + 1}</i><b>${esc(a)}</b></div>`;
        }).join("");
        cuerpo = `<div class="centro">${h2}<div class="ciclo${n > 3 ? " chico" : ""}"><svg viewBox="0 0 920 660"><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/><g>${puntas}</g></svg>${l.texto ? `<span class="eje">${esc(l.texto)}</span>` : ""}${cartas}</div></div>`;
      } else if (l.forma === "capas") {
        const n = nodos.length;
        cuerpo = `<div class="centro">${h2}${l.texto ? `<p>${resaltar(l.texto)}</p>` : ""}<div class="capas">${nodos.map(([a, z], k) => `<div class="capa" style="width:calc(100% - ${(n - 1 - k) * 56}px);--m:${100 - k * 17}%"><b>${esc(a)}</b>${z ? `<span>${esc(z)}</span>` : ""}</div>`).join("")}</div></div>`;
      } else {
        cuerpo = `<div class="centro">${h2}${l.texto ? `<p>${resaltar(l.texto)}</p>` : ""}<div class="flujo">${nodos.map(([a, z], k) => `<div class="paso"><i>${k + 1}</i><div><b>${esc(a)}</b>${z ? `<span>${esc(z)}</span>` : ""}</div></div>`).join("")}</div></div>`;
      }
    } else if (l.tipo === "frase") {
      cuerpo = `${img("bg")}<div class="centro"><h1 style="font-size:${tam(l.titulo, 0.74)}px">${resaltar(l.titulo)}</h1>${lista(l.puntos)}${l.texto ? `<span class="cta">${esc(l.texto)}</span>` : ""}</div>`;
    } else {
      cuerpo = `${img("bg")}<div class="centro"><h1 style="font-size:${tam(l.titulo)}px">${resaltar(l.titulo)}</h1>${l.texto ? `<p>${resaltar(l.texto)}</p>` : ""}${lista(l.puntos)}</div>`;
    }
    return `<section class="${clases}">${cabeza}${cuerpo}${pie}</section>`;
  };

  const TINTA = "#1c1c1c";
  return `<!doctype html><html><head><meta charset="utf-8">${t.enlace}<style>
${t.css}
@page{size:${ANCHO}px ${ALTO}px;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${ANCHO}px;background:${c.fondo}}
.l{position:relative;width:${ANCHO}px;height:${ALTO}px;padding:72px 80px;display:flex;flex-direction:column;overflow:hidden;page-break-after:always;font-family:${t.texto}}
/* Colores que usan los diagramas: cambian con el fondo de la lámina. */
.oscuro{background:${c.fondo};color:${c.texto};--tinta:${c.texto};--fondo:${c.fondo};--acento:${c.acento};--acento2:${c.acento2};--suave:rgba(255,255,255,.1);--carta:color-mix(in srgb,${c.fondo} 86%,#fff);--sobre:#fff}
.claro{background:${c.claro};color:${TINTA};--tinta:${TINTA};--fondo:${c.claro};--acento:${c.acento};--acento2:${c.acento2};--suave:rgba(0,0,0,.07);--carta:#fff;--sobre:${TINTA}}
.acento{background:${c.acento2};color:#fff;--tinta:#fff;--fondo:${c.acento2};--acento:${TINTA};--acento2:#fff;--suave:rgba(255,255,255,.18);--carta:#fff;--sobre:${TINTA}}
header,footer{display:flex;align-items:center;justify-content:space-between;position:relative;z-index:2;min-height:76px;gap:24px}
.logo{height:72px;max-width:400px;object-fit:contain;object-position:left}
/* Sobre el color de la marca el logo va en blanco: sus propios colores se perderían contra el fondo. */
.acento .logo,.acento .logo-txt img{filter:brightness(0) invert(1)}
.logo-txt{display:flex;align-items:center;gap:16px;font-family:${t.titulos};font-weight:800;font-size:44px}
.logo-txt img{height:60px}
.tag{font-size:23px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;opacity:.66;text-align:right}
.dom{border:3px solid ${c.acento};border-radius:999px;padding:10px 28px;font-size:29px;font-weight:600}
.claro .dom{background:#fff}
.acento .dom{border-color:#fff}
.pag{display:flex;align-items:center;gap:20px;font-size:27px;font-weight:500;opacity:.9}
.flecha{flex:none;width:66px;height:66px;border-radius:50%;background:${c.acento2};color:${TINTA};display:flex;align-items:center;justify-content:center}
.flecha svg{width:34px;height:34px;display:block}
.acento .flecha{background:#fff}
.centro{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;position:relative;z-index:2;padding:40px 0}
h1,h2{font-family:${t.titulos};font-weight:600;letter-spacing:-.02em;line-height:1.14;text-wrap:balance}
mark{background:${c.acento2};color:${TINTA};padding:.02em .22em;border-radius:.18em;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.claro mark{color:#fff}
.acento mark{background:${TINTA};color:#fff}
p{font-size:38px;line-height:1.42;margin-top:34px;opacity:.88;text-wrap:pretty}
p mark,li mark,.filas mark,.col mark{background:none;color:inherit;font-weight:700;padding:0}
ul{list-style:none;margin-top:38px;display:flex;flex-direction:column;gap:20px}
li{font-size:37px;line-height:1.32;padding-left:44px;position:relative}
li::before{content:"";position:absolute;left:4px;top:.48em;width:15px;height:15px;border-radius:50%;background:${c.acento}}
.acento li::before{background:#fff}
.bg{position:absolute;inset:0;background-size:cover;background-position:center;${bn}}
.oscuro .bg{opacity:.3}
.claro .bg{opacity:.13}
.acento .bg{opacity:.2;mix-blend-mode:multiply}
/* puntos con foto: la foto ocupa media lámina */
.mitad{position:absolute;top:0;bottom:0;width:43%;background-size:cover;background-position:center;${bn}}
.split.der .mitad{right:0}
.split.izq .mitad{left:0}
.split.der{padding-right:calc(43% + 56px)}
.split.izq{padding-left:calc(43% + 56px)}
.split .tag{display:none}
.split li{font-size:33px}
.split p{font-size:34px}
/* paso numerado */
.tira{height:390px;border-radius:30px;background-size:cover;background-position:center;margin-bottom:52px;flex:none;${bn}}
.fila{display:flex;align-items:center;gap:30px}
.num{flex:none;width:108px;height:108px;border-radius:50%;background:linear-gradient(135deg,${c.acento2},${c.acento});color:#fff;font-family:${t.titulos};font-weight:700;font-size:58px;display:flex;align-items:center;justify-content:center}
.acento .num{background:#fff;color:${c.acento2}}
/* tarjeta */
.t-tarjeta .centro{padding-top:70px}
.card{position:relative;background:#fff;color:${TINTA};border-radius:44px;padding:46px;box-shadow:0 30px 80px rgba(0,0,0,.3)}
.chip{position:absolute;top:-34px;left:40px;background:${c.acento2};color:#fff;font-weight:700;font-size:31px;letter-spacing:.03em;text-transform:uppercase;padding:13px 28px;border-radius:18px}
.card .img{height:330px;border-radius:24px;background-size:cover;background-position:center;margin-bottom:38px;${bn}}
.card h2{font-size:56px;font-weight:700}
.card p{font-size:34px;margin-top:20px}
.card ul{margin-top:26px;gap:14px}
.card li{font-size:34px;padding-left:38px}
.card li::before{background:${TINTA};width:12px;height:12px}
.card mark{background:none;color:${c.acento2};padding:0}
/* lista de verificación */
.t-lista h2,.t-comparacion h2{text-align:center}
.t-lista p{text-align:center}
.filas{margin-top:54px;border-radius:34px;overflow:hidden;background:#fff;color:${TINTA}}
.claro .filas{background:${c.fondo};color:${c.texto}}
.filas div{display:flex;align-items:center;gap:30px;padding:30px 40px;font-size:38px;line-height:1.25;border-top:2px solid rgba(128,128,128,.28)}
.filas div:first-child{border-top:0}
.si{flex:none;width:92px;height:50px;border-radius:999px;background:${c.acento2};position:relative}
.si::after{content:"";position:absolute;right:5px;top:5px;width:40px;height:40px;border-radius:50%;background:#fff}
/* comparación */
.cols{display:grid;grid-template-columns:1fr 1fr;gap:34px;margin-top:56px}
.col{background:#fff;color:${TINTA};border-radius:30px;overflow:hidden;display:flex;flex-direction:column}
.col b{display:block;padding:24px 16px;text-align:center;font-family:${t.titulos};font-size:38px;font-weight:700;color:#fff}
.col.a b{background:${c.acento}}
.col.z b{background:${c.acento2}}
.col span{flex:1;display:flex;align-items:center;justify-content:center;text-align:center;padding:28px 22px;font-size:32px;line-height:1.28;border-top:2px solid #e6e6e6}
/* diagrama */
.dib{margin-top:44px;flex:0 1 auto;min-height:0}
.dib svg{display:block;width:100%;height:auto;max-height:740px;font-family:${t.texto};overflow:visible}
.t-diagrama p{font-size:33px;margin-top:24px}
.t-diagrama .tag{display:none}
.sis{margin-top:42px;border:4px solid ${TINTA};border-radius:40px;background:color-mix(in srgb,${c.acento2} 30%,#fff);overflow:hidden;box-shadow:10px 10px 0 rgba(0,0,0,.16)}
.sis svg{display:block;width:100%;height:auto;max-height:720px}
.sis rect{stroke:${TINTA};stroke-width:3.5}
.sis .caja{font-family:ui-monospace,"SF Mono",Menlo,"DejaVu Sans Mono","Liberation Mono",monospace;font-weight:700;fill:${TINTA};text-anchor:middle}
.sis polyline{fill:none;stroke:${TINTA};stroke-width:3.5;stroke-linejoin:round}
.sis marker path{fill:${TINTA}}
.sis .rot{font-family:ui-monospace,"SF Mono",Menlo,"DejaVu Sans Mono","Liberation Mono",monospace;font-size:17px;font-weight:600;fill:${TINTA};paint-order:stroke;stroke:color-mix(in srgb,${c.acento2} 30%,#fff);stroke-width:9px;stroke-linejoin:round}
/* Estilo sobrio: mismos trazos, con los colores y la tipografía de la marca. */
.sis.sobrio{border:0;box-shadow:none;background:var(--suave);border-radius:36px}
.sobrio rect{fill:var(--carta);stroke:rgba(128,128,128,.22);stroke-width:1.5}
.sobrio .caja{font-family:${t.titulos};font-weight:600;fill:var(--tinta)}
.acento .sobrio .caja{fill:${TINTA}}
.sobrio polyline{stroke:var(--acento2);stroke-width:3}
.sobrio marker path{fill:var(--acento2)}
.sobrio .rot{font-family:${t.texto};font-size:18px;font-weight:500;fill:var(--tinta);stroke:none;opacity:.75}
.ciclo{position:relative;width:920px;height:660px;margin-top:36px;flex:none}
.ciclo svg{position:absolute;inset:0;width:100%;height:100%}
.ciclo ellipse{fill:none;stroke:var(--acento2);stroke-width:3;opacity:.5}
.ciclo g path{fill:none;stroke:var(--acento2);stroke-width:5;stroke-linecap:round;stroke-linejoin:round}
.eje{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:300px;text-align:center;font-family:${t.titulos};font-weight:700;font-size:40px;line-height:1.18;letter-spacing:-.01em;color:var(--acento2);text-wrap:balance}
.nodo{position:absolute;transform:translate(-50%,-50%);width:max-content;display:flex;align-items:center;gap:18px;max-width:350px;padding:20px 30px 20px 20px;border-radius:999px;background:var(--carta);color:var(--tinta);box-shadow:0 14px 40px rgba(0,0,0,.14),0 0 0 1px rgba(128,128,128,.14)}
.acento .nodo{color:${TINTA}}
.nodo i,.paso i{flex:none;font-style:normal;width:58px;height:58px;border-radius:50%;background:var(--acento2);color:var(--fondo);font-family:${t.titulos};font-weight:700;font-size:29px;display:flex;align-items:center;justify-content:center}
.acento .nodo i{background:${c.acento2};color:#fff}
.nodo b{font-family:${t.titulos};font-weight:600;font-size:32px;line-height:1.15;letter-spacing:-.01em}
.chico .nodo{max-width:300px}
.chico .nodo b{font-size:29px}
.chico .eje{width:240px;font-size:34px}
.flujo{margin-top:54px;display:flex;flex-direction:column}
.paso{position:relative;display:flex;gap:32px;padding-bottom:42px}
.paso:last-child{padding-bottom:0}
.paso:not(:last-child)::before{content:"";position:absolute;left:28px;top:66px;bottom:8px;width:3px;border-radius:2px;background:var(--acento2);opacity:.4}
.paso b{display:block;font-family:${t.titulos};font-weight:600;font-size:40px;line-height:1.18;letter-spacing:-.01em;margin-top:5px}
.paso span{display:block;font-size:31px;line-height:1.36;opacity:.72;margin-top:8px;text-wrap:pretty}
.capas{margin-top:54px;display:flex;flex-direction:column;align-items:center;gap:14px}
.capa{border-radius:28px;padding:28px 40px;text-align:center;background:color-mix(in srgb,var(--acento2) var(--m),var(--fondo));color:var(--sobre)}
.capa b{display:block;font-family:${t.titulos};font-weight:600;font-size:38px;line-height:1.18;letter-spacing:-.01em}
.capa span{display:block;font-size:29px;line-height:1.3;opacity:.8;margin-top:6px}
/* frase de cierre */
.t-frase .centro{align-items:center;text-align:center}
.t-frase h1{font-weight:700}
.t-frase ul{align-items:center}
.cta{margin-top:52px;background:${c.acento2};color:#fff;font-weight:600;font-size:37px;line-height:1.3;padding:24px 44px;border-radius:24px;max-width:860px}
.acento .cta{background:${TINTA}}
</style></head><body>${d.laminas.map(lamina).join("\n")}
<script>
// ?p=N deja visible solo la lámina N (para capturarla); sin parámetro se imprimen todas (PDF).
const q = new URLSearchParams(location.search);
const p = Number(q.get("p"));
if (p) document.querySelectorAll(".l").forEach((el, i) => { if (i !== p - 1) el.remove(); });
// ?medir=1: anota en el título qué láminas tienen texto que no cabe (se lee con --dump-dom).
if (q.get("medir")) document.fonts.ready.then(() => {
  const mal = [];
  document.querySelectorAll(".l").forEach((el, i) => {
    const r = el.getBoundingClientRect();
    // No cabe si algún bloque tiene más contenido que caja (texto recortado o palabra que se sale)
    // o si queda fuera de los márgenes de la lámina.
    const caja = (x) => { const b = x.getBoundingClientRect(); return b.right > r.right - 20 || b.left < r.left + 20 || b.bottom > r.bottom - 60 || b.top < r.top + 60; };
    // Contenedores: más contenido que caja (el margen de 16 px ignora los trazos de las letras grandes).
    const lleno = [...el.querySelectorAll(".centro,.card,.filas,.col,.nodo")].some((x) => x.scrollHeight > x.clientHeight + 16 || caja(x));
    // Textos: una palabra más ancha que su renglón, o el bloque fuera de los márgenes.
    const ancho = [...el.querySelectorAll("h1,h2,p,li,.cta,.filas span,.col span,.nodo b,.paso b,.paso span,.capa b,.capa span,.eje")].some((x) => x.scrollWidth > x.clientWidth + 6 || caja(x));
    const fuera = lleno || ancho;
    if (fuera) mal.push(i + 1);
  });
  document.title = "MEDIDAS:" + JSON.stringify(mal);
});
</script></body></html>`;
}

/* ---------- Chrome ---------- */

/** Chrome o Chromium instalado (se puede fijar con MARKETOR_CHROME). */
export function chrome(): string {
  const candidatos = [
    process.env.MARKETOR_CHROME,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ].filter((x): x is string => !!x);
  const c = candidatos.find((x) => fs.existsSync(x));
  if (!c) throw new Error("Para generar las imágenes se necesita Google Chrome instalado.");
  return c;
}

/**
 * Chrome de uno en uno. Varios a la vez (al proponer una semana se generan muchos posts juntos) se
 * estorban: escriben la imagen pero no alcanzan a cerrar bien y devuelven error.
 */
let cola: Promise<unknown> = Promise.resolve();
export function enFila<T>(fn: () => Promise<T>): Promise<T> {
  const r = cola.then(fn, fn);
  cola = r.catch(() => {});
  return r;
}

const tieneContenido = (f: string) => fs.existsSync(f) && fs.statSync(f).size > 0;

/**
 * Corre Chrome para producir `salida`. Si Chrome escribió el archivo pero cerró mal (pasa cuando la
 * máquina está cargada), el archivo sirve y no se toma como error. Si no lo escribió, reintenta.
 */
export async function conChrome(bin: string, args: string[], salida: string, timeout: number): Promise<void> {
  let ultimo = "";
  for (let intento = 0; intento < 3; intento++) {
    const perfil = fs.mkdtempSync(path.join(os.tmpdir(), "marketor-chrome-"));
    try {
      fs.rmSync(salida, { force: true });
      await run(bin, [...args, `--user-data-dir=${perfil}`], { timeout });
      if (tieneContenido(salida)) return;
      ultimo = "Chrome terminó sin escribir el archivo.";
    } catch (e) {
      if (tieneContenido(salida)) return;
      ultimo = (e as { killed?: boolean }).killed ? "Chrome tardó demasiado." : "Chrome se cerró con un error.";
    } finally {
      fs.rmSync(perfil, { recursive: true, force: true });
    }
    await new Promise((r) => setTimeout(r, 1500 * (intento + 1)));
  }
  throw new Error(`No se pudo dibujar la imagen después de tres intentos. ${ultimo} Abre el post y pulsa “Guardar cambios” para intentarlo otra vez.`);
}

/** Genera las imágenes del post (1.jpg, 2.jpg…) y, si es carrusel, carrusel.pdf. Devuelve cuántas imágenes hizo. */
export function generarImagenes(postId: number, b: Brand, d: Diseno): Promise<number> {
  return enFila(async () => await dibujar(postId, b, d));
}

async function dibujar(postId: number, b: Brand, d: Diseno): Promise<number> {
  const dir = carpetaPost(postId);
  const tmp = `${dir}.tmp`;
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  try {
    fs.writeFileSync(path.join(tmp, "post.html"), renderHtml(b, d));
    const bin = chrome();
    const url = pathToFileURL(path.join(tmp, "post.html")).href;
    const base = ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--allow-file-access-from-files", "--virtual-time-budget=6000"];
    // En el servidor (Linux, dentro de Docker): sin sandbox de Chrome (el contenedor ya aísla y corre sin
    // root), sin /dev/shm pequeño y con tipografías dibujadas igual que en la Mac.
    if (process.platform === "linux") base.push("--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--no-zygote");
    const n = cuantas(d);
    for (let i = 1; i <= n; i++) {
      await avance(n > 1 ? `Dibujando la lámina ${i} de ${n}` : "Dibujando la imagen", ((i - 1) / n) * 100);
      const png = path.join(tmp, `${i}.png`);
      await conChrome(bin, [...base, "--force-device-scale-factor=1", `--window-size=${ANCHO},${ALTO}`, `--screenshot=${png}`, `${url}?p=${i}`], png, 60_000);
      await sharp(png).resize(ANCHO, ALTO, { fit: "cover", position: "top" }).jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toFile(path.join(tmp, `${i}.jpg`));
      fs.rmSync(png);
    }
    // Láminas con texto desbordado, para la revisión de calidad.
    let desbordes: number[] = [];
    try {
      const { stdout } = await run(bin, [...base, "--dump-dom", `${url}?medir=1`], { timeout: 60_000, maxBuffer: 20_000_000 });
      desbordes = JSON.parse(stdout.match(/<title>MEDIDAS:(\[[\d,]*\])<\/title>/)?.[1] ?? "[]");
    } catch {
      /* sin medidas: la revisión visual sigue funcionando */
    }
    fs.writeFileSync(path.join(tmp, "medidas.json"), JSON.stringify({ desbordes }));
    if (n > 1) {
      await avance("Armando el PDF del carrusel", 95);
      const pdf = path.join(tmp, "carrusel.pdf");
      // El PDF es un extra del carrusel: si no sale, el post sigue con sus imágenes.
      await conChrome(bin, [...base, "--no-pdf-header-footer", `--print-to-pdf=${pdf}`, url], pdf, 90_000).catch(() => {});
    }
    fs.rmSync(dir, { recursive: true, force: true });
    fs.renameSync(tmp, dir);
    return n;
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
}

/**
 * Dibuja documentos HTML sueltos a JPEG con Chrome (en la misma fila que las láminas). Cada salida es
 * un archivo HTML ya armado y el tamaño de la ventana; devuelve las que salieron.
 */
export function dibujarHtml(salidas: { html: string; ancho: number; alto: number; jpg: string }[]): Promise<number> {
  return enFila(async () => {
    const bin = chrome();
    const base = ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--allow-file-access-from-files", "--virtual-time-budget=6000"];
    if (process.platform === "linux") base.push("--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--no-zygote");
    let n = 0;
    for (const s of salidas) {
      fs.mkdirSync(path.dirname(s.jpg), { recursive: true });
      const html = s.jpg.replace(/\.jpg$/, ".html");
      const png = s.jpg.replace(/\.jpg$/, ".png");
      fs.writeFileSync(html, s.html);
      try {
        await conChrome(bin, [...base, "--force-device-scale-factor=1", `--window-size=${s.ancho},${s.alto}`, `--screenshot=${png}`, pathToFileURL(html).href], png, 60_000);
        await sharp(png).resize(s.ancho, s.alto, { fit: "cover", position: "top" }).jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toFile(s.jpg);
        n++;
      } finally {
        fs.rmSync(png, { force: true });
        fs.rmSync(html, { force: true });
      }
    }
    return n;
  });
}
