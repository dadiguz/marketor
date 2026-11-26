import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { z } from "zod";
import { carpetaMarca, carpetaPost } from "./paths";
import { archivosDe, coloresDe, type Brand } from "./marca";
import { esc } from "./text";

/**
 * Assets de un post: una plantilla HTML con la marca (colores, tipografías, logo y fotos propias)
 * que Chrome convierte en imágenes de 1080×1350 (formato 4:5, válido en Instagram, Facebook y LinkedIn).
 * Las imágenes salen en JPEG porque Instagram no acepta PNG. Los carruseles también salen en PDF,
 * que es como LinkedIn publica un carrusel orgánico.
 */
const run = promisify(execFile);
export const ANCHO = 1080;
export const ALTO = 1350;

export const PLANTILLAS = {
  titular: "Titular sobre fondo oscuro",
  claro: "Titular sobre fondo claro",
  foto: "Foto de la marca con titular",
  carrusel: "Carrusel de varias láminas",
} as const;

export const DisenoSchema = z.object({
  plantilla: z.enum(["titular", "claro", "foto", "carrusel"]).default("titular"),
  etiqueta: z.string().trim().max(60).default(""),
  /** Las palabras entre *asteriscos* van en el color de acento. */
  titular: z.string().trim().max(220).default(""),
  cuerpo: z.string().trim().max(420).default(""),
  foto: z.string().trim().default(""),
  laminas: z.array(z.object({ titulo: z.string().trim().max(90), texto: z.string().trim().max(320).default("") })).max(8).default([]),
  cierre: z.string().trim().max(120).default(""),
});
export type Diseno = z.infer<typeof DisenoSchema>;
export const disenoDe = (json: string): Diseno => {
  try {
    return DisenoSchema.parse(JSON.parse(json));
  } catch {
    return DisenoSchema.parse({});
  }
};
/** Cuántas imágenes produce un diseño. */
export const cuantas = (d: Diseno) => (d.plantilla === "carrusel" ? d.laminas.length + 2 : 1);

/* ---------- Marca: logo, fotos y tipografías ---------- */

const PESOS: [RegExp, number][] = [[/extrabold|black|heavy/i, 800], [/semibold|demi/i, 600], [/bold/i, 700], [/medium/i, 500], [/light/i, 300], [/regular|normal|book/i, 400]];
const familia = (archivo: string) => archivo.replace(/\.[a-z0-9]+$/i, "").split(/[-_]/)[0].replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

function tipografias(b: Brand): { css: string; enlace: string; titulos: string; texto: string } {
  const dir = carpetaMarca(b.slug, "fuentes");
  const locales = archivosDe(b.slug, "fuentes");
  const caras = locales.map((f) => {
    const peso = PESOS.find(([re]) => re.test(f))?.[1];
    const fam = familia(f);
    return { fam, css: `@font-face{font-family:"${fam}";src:url("${pathToFileURL(path.join(dir, f)).href}");font-weight:${peso ?? "100 900"};font-display:block}` };
  });
  const tiene = (nombre: string) => caras.some((c) => c.fam.replace(/\s/g, "") === nombre.toLowerCase().replace(/\s/g, ""));
  // Lo que no esté en la carpeta de fuentes se pide a Google Fonts (sin conexión se usa la tipografía del sistema).
  const deGoogle = [...new Set([b.fuente_titulos, b.fuente_texto, "JetBrains Mono"].filter((n) => n && !tiene(n)))];
  const enlace = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${deGoogle.map((n) => `family=${encodeURIComponent(n).replace(/%20/g, "+")}:wght@400;500;600;700;800`).join("&")}&display=block">`;
  const pila = (n: string) => `${n ? `"${tiene(n) ? caras.find((c) => c.fam.replace(/\s/g, "") === n.toLowerCase().replace(/\s/g, ""))!.fam : n}", ` : ""}-apple-system, "Helvetica Neue", Arial, sans-serif`;
  return { css: caras.map((c) => c.css).join("\n"), enlace, titulos: pila(b.fuente_titulos), texto: pila(b.fuente_texto || b.fuente_titulos) };
}

/** logo.* (para fondo oscuro), logo-claro.* (para fondo claro) e isotipo.*; lo que falte se sustituye por el nombre. */
function logos(b: Brand) {
  const dir = carpetaMarca(b.slug, "logos");
  const fs_ = archivosDe(b.slug, "logos");
  const url = (base: string) => {
    const f = fs_.find((x) => x.replace(/\.[a-z0-9]+$/i, "") === base);
    return f ? pathToFileURL(path.join(dir, f)).href : null;
  };
  return { oscuro: url("logo"), claro: url("logo-claro"), isotipo: url("isotipo") };
}

/* ---------- HTML ---------- */

const acentuar = (s: string) => esc(s).replace(/\*([^*]+)\*/g, "<em>$1</em>");
const tamano = (s: string, escala = 1) => {
  const n = s.replace(/\*/g, "").length;
  return Math.round((n < 34 ? 124 : n < 60 ? 104 : n < 90 ? 86 : n < 130 ? 72 : 60) * escala);
};
const dominio = (sitio: string) => sitio.replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, "");

export function renderHtml(b: Brand, d: Diseno): string {
  const c = coloresDe(b);
  const t = tipografias(b);
  const l = logos(b);
  const fotoPath = d.foto && archivosDe(b.slug, "fotos").includes(d.foto) ? pathToFileURL(path.join(carpetaMarca(b.slug, "fotos"), d.foto)).href : null;

  const marca = (oscuro: boolean) => {
    const src = oscuro ? l.oscuro : (l.claro ?? null);
    if (src) return `<img class="logo" src="${src}" alt="">`;
    return `<span class="logo-txt">${l.isotipo ? `<img src="${l.isotipo}" alt="">` : ""}${esc(b.nombre)}</span>`;
  };
  const pie = (oscuro: boolean, extra = "") => `<footer>${marca(oscuro)}<span class="mono">${esc(extra || dominio(b.sitio))}</span></footer>`;
  const cabeza = (etiqueta: string) => `<header><span class="mono">${esc(etiqueta)}</span>${l.isotipo ? `<img class="iso" src="${l.isotipo}" alt="">` : ""}</header>`;
  const bloque = (titular: string, cuerpo: string, escala = 1) =>
    `<div class="centro"><i class="barra"></i><h1 style="font-size:${tamano(titular, escala)}px">${acentuar(titular)}</h1>${cuerpo ? `<p>${esc(cuerpo)}</p>` : ""}</div>`;

  const laminas: string[] = [];
  if (d.plantilla === "foto" && fotoPath) {
    laminas.push(`<section class="l oscuro foto"><div class="img" style="background-image:url('${fotoPath}')"></div>${cabeza(d.etiqueta)}${bloque(d.titular, d.cuerpo, 0.9)}${pie(true)}</section>`);
  } else if (d.plantilla === "carrusel") {
    const total = d.laminas.length + 2;
    laminas.push(`<section class="l oscuro">${cabeza(d.etiqueta)}${bloque(d.titular, d.cuerpo)}${pie(true, `1 / ${total}  →`)}</section>`);
    d.laminas.forEach((x, i) => {
      const oscuro = i % 2 === 1;
      laminas.push(
        `<section class="l ${oscuro ? "oscuro" : "claro"}">${cabeza(d.etiqueta)}<div class="centro"><span class="num">${String(i + 1).padStart(2, "0")}</span><h2>${acentuar(x.titulo)}</h2>${x.texto ? `<p>${esc(x.texto)}</p>` : ""}</div>${pie(oscuro, `${i + 2} / ${total}  →`)}</section>`,
      );
    });
    laminas.push(`<section class="l oscuro cierre">${cabeza(d.etiqueta)}${bloque(d.cierre || b.nombre, "", 0.85)}${pie(true, dominio(b.sitio))}</section>`);
  } else {
    const oscuro = d.plantilla !== "claro";
    laminas.push(`<section class="l ${oscuro ? "oscuro" : "claro"}">${cabeza(d.etiqueta)}${bloque(d.titular, d.cuerpo)}${pie(oscuro)}</section>`);
  }

  return `<!doctype html><html><head><meta charset="utf-8">${t.enlace}<style>
${t.css}
@page{size:${ANCHO}px ${ALTO}px;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${ANCHO}px;background:${c.fondo}}
.l{position:relative;width:${ANCHO}px;height:${ALTO}px;padding:84px;display:flex;flex-direction:column;overflow:hidden;page-break-after:always;font-family:${t.texto}}
.oscuro{background:${c.fondo};color:${c.texto}}
.claro{background:${c.claro};color:${c.fondo}}
header,footer{display:flex;align-items:center;justify-content:space-between;position:relative;z-index:2}
.mono{font-family:"JetBrains Mono",ui-monospace,Menlo,monospace;font-size:24px;letter-spacing:.22em;text-transform:uppercase;opacity:.62}
.iso{height:46px}
.logo{height:76px;max-width:420px;object-fit:contain;object-position:left}
.logo-txt{display:flex;align-items:center;gap:18px;font-family:${t.titulos};font-weight:800;font-size:44px;letter-spacing:-.01em}
.logo-txt img{height:60px}
.centro{flex:1;display:flex;flex-direction:column;justify-content:center;position:relative;z-index:2;padding:40px 0}
.barra{display:block;width:132px;height:9px;background:${c.acento};margin-bottom:52px}
.claro .barra{background:${c.acento2}}
h1,h2{font-family:${t.titulos};font-weight:600;letter-spacing:-.025em;line-height:1.04;text-wrap:balance}
h2{font-size:82px}
h1 em,h2 em{font-style:normal;color:${c.acento}}
.claro h1 em,.claro h2 em{color:inherit;font-weight:800}
p{margin-top:44px;font-size:39px;line-height:1.42;opacity:.78;max-width:880px;text-wrap:pretty}
.num{font-family:"JetBrains Mono",ui-monospace,Menlo,monospace;font-size:34px;font-weight:600;color:${c.fondo};background:${c.acento};align-self:flex-start;padding:10px 20px;margin-bottom:48px}
.foto .img{position:absolute;inset:0;background-size:cover;background-position:center}
.foto .img::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,${c.fondo}b3 0%,${c.fondo}33 26%,${c.fondo}e6 62%,${c.fondo} 82%)}
.foto .centro{justify-content:flex-end;padding-bottom:70px}
.cierre .centro{align-items:flex-start}
</style></head><body>${laminas.join("\n")}
<script>
// ?p=N deja visible solo la lámina N (para capturarla); sin parámetro se imprimen todas (PDF).
const p = Number(new URLSearchParams(location.search).get("p"));
if (p) document.querySelectorAll(".l").forEach((el, i) => { if (i !== p - 1) el.remove(); });
</script></body></html>`;
}

/* ---------- Chrome ---------- */

/** Chrome o Chromium instalado (se puede fijar con MARKETOR_CHROME). */
function chrome(): string {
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

/** Genera las imágenes del post (1.jpg, 2.jpg…) y, si es carrusel, carrusel.pdf. Devuelve cuántas imágenes hizo. */
export async function generarImagenes(postId: number, b: Brand, d: Diseno): Promise<number> {
  const dir = carpetaPost(postId);
  const tmp = `${dir}.tmp`;
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  try {
    fs.writeFileSync(path.join(tmp, "post.html"), renderHtml(b, d));
    const bin = chrome();
    const url = pathToFileURL(path.join(tmp, "post.html")).href;
    const base = ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--virtual-time-budget=6000"];
    const n = d.plantilla === "foto" && !d.foto ? 1 : cuantas(d);
    for (let i = 1; i <= n; i++) {
      const png = path.join(tmp, `${i}.png`);
      await run(bin, [...base, "--force-device-scale-factor=1", `--window-size=${ANCHO},${ALTO}`, `--screenshot=${png}`, `${url}?p=${i}`], { timeout: 60_000 });
      if (!fs.existsSync(png)) throw new Error("Chrome no generó la imagen.");
      await sharp(png).resize(ANCHO, ALTO, { fit: "cover", position: "top" }).jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toFile(path.join(tmp, `${i}.jpg`));
      fs.rmSync(png);
    }
    if (n > 1) await run(bin, [...base, "--no-pdf-header-footer", `--print-to-pdf=${path.join(tmp, "carrusel.pdf")}`, url], { timeout: 90_000 });
    fs.rmSync(dir, { recursive: true, force: true });
    fs.renameSync(tmp, dir);
    return n;
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
}
