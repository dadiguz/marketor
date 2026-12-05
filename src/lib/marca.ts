import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { all, get, run, tx, insert } from "./db";
import { carpetaMarca, dataDir } from "./paths";
import { nombreSeguro, slugify } from "./text";
import { esZip, leerZip, zip, type Entrada } from "./zip";

/**
 * Marca como paquete: un .zip con marca.md (identidad, redes, fuentes y topics) y sus archivos
 * (logos, fotos, fuentes tipográficas, referencias). Se exporta, se comparte y se importa.
 * El repositorio no trae marcas; cada equipo importa las suyas.
 * Formato de marca.md: encabezados "##" fijos, listas con "-" y etiquetas entre corchetes.
 */

export const REDES = { linkedin: "LinkedIn", instagram: "Instagram", facebook: "Facebook", x: "X" } as const;
export type Red = keyof typeof REDES;
export const IDIOMAS = { es: "Español", en: "Inglés" } as const;
export const TIPOS = { empresa: "Empresa", actualidad: "Actualidad tech", opinion: "Opinión", efemeride: "Efeméride" } as const;
export type Tipo = keyof typeof TIPOS;
/** Días ISO: 1 = lunes … 7 = domingo. */
export const DIAS = ["lun", "mar", "mie", "jue", "vie", "sab", "dom"] as const;

export const COLORES_DEFECTO = { fondo: "#0a0a0c", texto: "#f2efe7", acento: "#d4a564", acento2: "#6b9e8a", claro: "#f3efe6" };
export type Colores = typeof COLORES_DEFECTO;
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Los colores van en formato #rrggbb");

export const BrandDocSchema = z.object({
  nombre: z.string().trim().min(1, "Escribe el nombre de la marca").max(80),
  descripcion: z.string().trim().default(""),
  voz: z.string().trim().default(""),
  sitio: z.string().trim().default(""),
  colores: z.object({ fondo: hex, texto: hex, acento: hex, acento2: hex, claro: hex }).default(COLORES_DEFECTO),
  fuenteTitulos: z.string().trim().max(60).default(""),
  fuenteTexto: z.string().trim().max(60).default(""),
  /** Las fotos de las imágenes se pasan a blanco y negro. */
  fotosBn: z.boolean().default(false),
  /** Los diagramas de sistema van en estilo "vivo": cajas de colores con contorno oscuro y letra de código. Apagado, van sobrios, con los colores y la tipografía de la marca. */
  diagramasVivos: z.boolean().default(false),
  si: z.array(z.string().trim().min(1)).default([]),
  no: z.array(z.string().trim().min(1)).default([]),
  pilares: z.array(z.object({ nombre: z.string().trim().min(1), descripcion: z.string().trim().default("") })).default([]),
  redes: z
    .array(
      z.object({
        red: z.enum(["linkedin", "instagram", "facebook", "x"]),
        activa: z.boolean().default(true),
        idioma: z.enum(["es", "en"]).default("es"),
        dias: z.array(z.number().int().min(1).max(7)).default([]),
        hora: z.string().regex(/^\d{2}:\d{2}$/).default("10:00"),
        aprobacion: z.boolean().default(true),
      }),
    )
    .default([]),
  /** rss: la dirección del feed. dailydev y x: una referencia como "bookmarks" o "lista/123" (ver lib/fuentes.ts). */
  fuentes: z
    .array(z.object({ nombre: z.string().trim().min(1), tipo: z.enum(["rss", "dailydev", "x"]).default("rss"), url: z.string().trim().min(1) }))
    .default([]),
  topics: z
    .array(z.object({ titulo: z.string().trim().min(1), tipo: z.enum(["empresa", "actualidad", "opinion", "efemeride"]).default("actualidad"), url: z.string().trim().default(""), notas: z.string().trim().default("") }))
    .default([]),
});
export type BrandDoc = z.infer<typeof BrandDocSchema>;

export const docVacio = (nombre: string): BrandDoc =>
  BrandDocSchema.parse({ nombre, redes: (Object.keys(REDES) as Red[]).filter((r) => r !== "x").map((red) => ({ red, dias: red === "linkedin" ? [2, 4] : [1, 3, 5] })) });

/* ---------- Escribir ---------- */

const bullets = (xs: string[]) => (xs.length ? xs.map((x) => `- ${x}`).join("\n") : "- (vacío)");
const limpio = (s: string) => s.replace(/[\[\]\r\n]+/g, " ").trim();

export function toMarkdown(d: BrandDoc): string {
  const c = d.colores;
  return [
    `# ${d.nombre}`,
    "",
    "## Descripción",
    d.descripcion || "(vacío)",
    "",
    "## Voz",
    d.voz || "(vacío)",
    "",
    "## Sitio",
    d.sitio || "(vacío)",
    "",
    "## Colores",
    bullets([`fondo: ${c.fondo}`, `texto: ${c.texto}`, `acento: ${c.acento}`, `acento2: ${c.acento2}`, `claro: ${c.claro}`]),
    "",
    "## Tipografías",
    bullets([`titulos: ${d.fuenteTitulos || "(vacío)"}`, `texto: ${d.fuenteTexto || "(vacío)"}`]),
    "",
    "## Estilo",
    bullets([`fotos: ${d.fotosBn ? "blanco y negro" : "color"}`, `diagramas: ${d.diagramasVivos ? "vivos" : "sobrios"}`]),
    "",
    "## Sí afirmar",
    bullets(d.si),
    "",
    "## No afirmar",
    bullets(d.no),
    "",
    "## Pilares",
    bullets(d.pilares.map((p) => (p.descripcion ? `${p.nombre}: ${p.descripcion}` : p.nombre))),
    "",
    "## Redes",
    bullets(
      d.redes.map(
        (r) => `${r.red} [activa: ${r.activa ? "sí" : "no"}] [idioma: ${r.idioma}] [dias: ${r.dias.map((n) => DIAS[n - 1]).join(", ") || "ninguno"}] [hora: ${r.hora}] [aprobacion: ${r.aprobacion ? "humana" : "automática"}]`,
      ),
    ),
    "",
    "## Fuentes",
    bullets(d.fuentes.map((f) => `${limpio(f.nombre)} [${f.tipo}: ${f.url}]`)),
    "",
    "## Topics",
    bullets(d.topics.map((t) => `${limpio(t.titulo)} [tipo: ${t.tipo}]${t.url ? ` [url: ${t.url}]` : ""}${t.notas ? ` [notas: ${limpio(t.notas)}]` : ""}`)),
    "",
  ].join("\n");
}

export const PLANTILLA_MD = toMarkdown({
  ...docVacio("Nombre de la marca"),
  descripcion: "Qué hace la empresa y para quién, en dos o tres frases.",
  voz: "Cómo habla la marca: cercana o formal, de tú o de usted, qué palabras evita.",
  sitio: "https://ejemplo.com",
  fuenteTitulos: "Manrope",
  fuenteTexto: "Plus Jakarta Sans",
  si: ["Algo que la marca sí puede decir de sí misma (un servicio, una ubicación, un dato real)."],
  no: ["Algo que nunca debe afirmar (cifras sin respaldo, clientes sin permiso, promesas)."],
  pilares: [{ nombre: "Pilar opcional", descripcion: "tema del que la marca habla seguido" }],
  fuentes: [{ nombre: "Blog de ejemplo", tipo: "rss", url: "https://ejemplo.com/rss.xml" }],
  topics: [{ titulo: "Un tema del que quieres publicar", tipo: "actualidad", url: "", notas: "ángulo o datos a incluir" }],
});

/* ---------- Leer ---------- */

const clave = (s: string) => slugify(s).replace(/-/g, " ");
const vacio = (s: string) => !s || /^\(vac[ií]o\)$/i.test(s.trim());

/** "texto [k: v] [k2: v2]" → { texto, tags } */
function conEtiquetas(linea: string): { texto: string; tags: Record<string, string> } {
  const tags: Record<string, string> = {};
  const texto = linea.replace(/\[([a-zA-Z0-9_]+):\s*([^\]]*)\]/g, (_, k: string, v: string) => ((tags[k.toLowerCase()] = v.trim()), "")).trim();
  return { texto, tags };
}

export function parseMarkdown(md: string): BrandDoc {
  const lineas = md.replace(/\r\n/g, "\n").split("\n");
  const titulo = lineas.find((l) => /^#\s+/.test(l))?.replace(/^#\s+/, "").trim();
  if (!titulo) throw new Error('Al archivo le falta el título: la primera línea debe ser "# Nombre de la marca".');
  const secciones = new Map<string, string[]>();
  let actual: string[] | null = null;
  for (const l of lineas) {
    const m = l.match(/^##\s+(.+)$/);
    if (m) secciones.set(clave(m[1]), (actual = []));
    else actual?.push(l);
  }
  const texto = (k: string) => {
    const t = (secciones.get(k) ?? []).join("\n").trim();
    return vacio(t) ? "" : t;
  };
  const lista = (k: string) =>
    (secciones.get(k) ?? [])
      .map((l) => l.match(/^\s*[-*]\s+(.*)$/)?.[1].trim() ?? "")
      .filter((l) => !vacio(l));
  const pares = (k: string) => Object.fromEntries(lista(k).map((l) => l.split(/:\s*/)).filter((p) => p.length >= 2).map(([a, ...b]) => [clave(a), b.join(":").trim()]));

  const colores = pares("colores");
  const tipos = pares("tipografias");
  const dia = (s: string) => DIAS.indexOf(slugify(s).slice(0, 3) as (typeof DIAS)[number]) + 1;
  const doc = {
    nombre: titulo,
    descripcion: texto("descripcion"),
    voz: texto("voz"),
    sitio: texto("sitio"),
    colores: { ...COLORES_DEFECTO, ...Object.fromEntries(Object.entries(colores).filter(([k]) => k in COLORES_DEFECTO)) },
    fuenteTitulos: vacio(tipos.titulos ?? "") ? "" : tipos.titulos,
    fuenteTexto: vacio(tipos.texto ?? "") ? "" : tipos.texto,
    fotosBn: /blanco/i.test(pares("estilo").fotos ?? ""),
    diagramasVivos: /vivo/i.test(pares("estilo").diagramas ?? ""),
    si: lista("si afirmar"),
    no: lista("no afirmar"),
    pilares: lista("pilares").map((l) => {
      const i = l.indexOf(":");
      return i < 0 ? { nombre: l, descripcion: "" } : { nombre: l.slice(0, i).trim(), descripcion: l.slice(i + 1).trim() };
    }),
    redes: lista("redes").map((l) => {
      const { texto: red, tags } = conEtiquetas(l);
      return {
        red: slugify(red),
        activa: !/^no/i.test(tags.activa ?? "sí"),
        idioma: tags.idioma ?? "es",
        dias: [...new Set((tags.dias ?? "").split(",").map(dia).filter((n) => n > 0))].sort(),
        hora: tags.hora ?? "10:00",
        aprobacion: !/^auto/i.test(tags.aprobacion ?? "humana"),
      };
    }),
    fuentes: lista("fuentes").map((l) => {
      const { texto: nombre, tags } = conEtiquetas(l);
      const tipo = (["rss", "dailydev", "x"] as const).find((t) => tags[t]) ?? "rss";
      return { nombre: nombre || tags[tipo], tipo, url: tags[tipo] ?? "" };
    }),
    topics: lista("topics").map((l) => {
      const { texto: t, tags } = conEtiquetas(l);
      return { titulo: t, tipo: tags.tipo ?? "actualidad", url: tags.url ?? "", notas: tags.notas ?? "" };
    }),
  };
  const r = BrandDocSchema.safeParse(doc);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new Error(`marca.md: ${i.message} (${i.path.join(" › ")})`);
  }
  return r.data;
}

/* ---------- Base de datos ---------- */

export type Brand = { id: number; slug: string; nombre: string; descripcion: string; voz: string; sitio: string; colores_json: string; fuente_titulos: string; fuente_texto: string; estilo_json: string };
export const getBrand = async (slug: string) => await get<Brand>("SELECT * FROM brands WHERE slug = ?", slug);

export function coloresDe(b: Pick<Brand, "colores_json">): Colores {
  try {
    return { ...COLORES_DEFECTO, ...JSON.parse(b.colores_json) };
  } catch {
    return COLORES_DEFECTO;
  }
}

export function estiloDe(b: Pick<Brand, "estilo_json">): { fotosBn: boolean; diagramasVivos: boolean } {
  try {
    const e = JSON.parse(b.estilo_json);
    return { fotosBn: !!e.fotosBn, diagramasVivos: !!e.diagramasVivos };
  } catch {
    return { fotosBn: false, diagramasVivos: false };
  }
}

type RedFila = { red: Red; activa: number; idioma: "es" | "en"; dias_json: string; hora: string; requiere_aprobacion: number };
export async function redesDe(brandId: number) {
  return (await all<RedFila>("SELECT red, activa, idioma, dias_json, hora, requiere_aprobacion FROM networks WHERE brand_id = ? ORDER BY id",brandId)).map((r) => ({
    red: r.red,
    activa: !!r.activa,
    idioma: r.idioma,
    dias: JSON.parse(r.dias_json) as number[],
    hora: r.hora,
    aprobacion: !!r.requiere_aprobacion,
  }));
}

/** Documento actual de una marca. Los topics solo se incluyen al exportar (los que siguen sin usar). */
export async function leerDoc(b: Brand, conTopics = false): Promise<BrandDoc> {
  const facts = await all<{ tipo: string; afirmacion: string }>("SELECT tipo, afirmacion FROM brand_facts WHERE brand_id = ? ORDER BY id", b.id);
  return {
    nombre: b.nombre,
    descripcion: b.descripcion,
    voz: b.voz,
    sitio: b.sitio,
    colores: coloresDe(b),
    fuenteTitulos: b.fuente_titulos,
    fuenteTexto: b.fuente_texto,
    fotosBn: estiloDe(b).fotosBn,
    diagramasVivos: estiloDe(b).diagramasVivos,
    si: facts.filter((f) => f.tipo === "si_afirmar").map((f) => f.afirmacion),
    no: facts.filter((f) => f.tipo === "no_afirmar").map((f) => f.afirmacion),
    pilares: await all<{ nombre: string; descripcion: string }>("SELECT nombre, descripcion FROM pillars WHERE brand_id = ? ORDER BY id", b.id),
    redes: await redesDe(b.id),
    fuentes: await all<{ nombre: string; tipo: "rss" | "dailydev" | "x"; url: string }>("SELECT nombre, tipo, url FROM sources WHERE brand_id = ? ORDER BY id", b.id),
    topics: conTopics
      ? await all<{ titulo: string; tipo: Tipo; url: string; notas: string }>("SELECT titulo, tipo, url, notas FROM topics WHERE brand_id = ? AND estado = 'nuevo' AND source_id IS NULL ORDER BY id", b.id)
      : [],
  };
}

/**
 * Guarda la identidad de una marca. Si ya existe (mismo slug) la actualiza y conserva posts, topics y referencias.
 * Pilares y fuentes se emparejan por nombre/URL para no romper lo que ya los usa.
 */
export async function guardarDoc(d: BrandDoc, slugExistente?: string): Promise<{ slug: string; nueva: boolean; }> {
  return await tx(async () => {
    const slug = slugExistente ?? slugify(d.nombre);
    const previa = await getBrand(slug);
    const campos = [d.nombre, d.descripcion, d.voz, d.sitio, JSON.stringify(d.colores), d.fuenteTitulos, d.fuenteTexto] as const;
    let id: number;
    if (previa) {
      id = previa.id;
      await run("UPDATE brands SET nombre = ?, descripcion = ?, voz = ?, sitio = ?, colores_json = ?, fuente_titulos = ?, fuente_texto = ? WHERE id = ?", ...campos, id);
    } else {
      id = await insert("INSERT INTO brands (nombre, descripcion, voz, sitio, colores_json, fuente_titulos, fuente_texto, slug) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", ...campos, slug);
    }
    await run("UPDATE brands SET estilo_json = ? WHERE id = ?", JSON.stringify({ fotosBn: d.fotosBn, diagramasVivos: d.diagramasVivos }), id);
    await run("DELETE FROM brand_facts WHERE brand_id = ?", id);
    for (const a of d.si) await run("INSERT INTO brand_facts (brand_id, tipo, afirmacion) VALUES (?, 'si_afirmar', ?)", id, a);
    for (const a of d.no) await run("INSERT INTO brand_facts (brand_id, tipo, afirmacion) VALUES (?, 'no_afirmar', ?)", id, a);

    const pilares = new Set(d.pilares.map((p) => p.nombre));
    for (const p of await all<{ id: number; nombre: string }>("SELECT id, nombre FROM pillars WHERE brand_id = ?", id)) if (!pilares.has(p.nombre)) await run("DELETE FROM pillars WHERE id = ?", p.id);
    for (const p of d.pilares) {
      const e = await get<{ id: number }>("SELECT id FROM pillars WHERE brand_id = ? AND nombre = ?", id, p.nombre);
      if (e) await run("UPDATE pillars SET descripcion = ? WHERE id = ?", p.descripcion, e.id);
      else await run("INSERT INTO pillars (brand_id, nombre, descripcion) VALUES (?, ?, ?)", id, p.nombre, p.descripcion);
    }

    await run("DELETE FROM networks WHERE brand_id = ?", id);
    for (const r of d.redes) {
      await run(
        "INSERT OR IGNORE INTO networks (brand_id, red, activa, idioma, dias_json, hora, requiere_aprobacion) VALUES (?, ?, ?, ?, ?, ?, ?)",
        id, r.red, r.activa ? 1 : 0, r.idioma, JSON.stringify(r.dias), r.hora, r.aprobacion ? 1 : 0,
      );
    }

    const urls = new Set(d.fuentes.map((f) => f.url));
    for (const s of await all<{ id: number; url: string }>("SELECT id, url FROM sources WHERE brand_id = ?", id)) if (!urls.has(s.url)) await run("DELETE FROM sources WHERE id = ?", s.id);
    for (const f of d.fuentes) {
      await run("INSERT INTO sources (brand_id, nombre, tipo, url) VALUES (?, ?, ?, ?) ON CONFLICT (brand_id, url) DO UPDATE SET nombre = excluded.nombre, tipo = excluded.tipo", id, f.nombre, f.tipo, f.url);
    }

    // Topics del archivo: se agregan los que no existan ya con el mismo título.
    for (const t of d.topics) {
      if (await get("SELECT 1 FROM topics WHERE brand_id = ? AND titulo = ?", id, t.titulo)) continue;
      await run("INSERT INTO topics (brand_id, titulo, tipo, url, notas, creado_por) VALUES (?, ?, ?, ?, ?, 'importado')", id, t.titulo, t.tipo, t.url, t.notas);
    }
    return { slug, nueva: !previa };
  });
}

/* ---------- Paquete .zip ---------- */

const CARPETAS = ["logos", "fotos", "fuentes", "referencias"] as const;
const EXT_OK: Record<(typeof CARPETAS)[number], RegExp> = {
  logos: /\.(svg|png|jpe?g|webp)$/i,
  fotos: /\.(png|jpe?g|webp)$/i,
  fuentes: /\.(woff2?|ttf|otf)$/i,
  referencias: /\.(png|jpe?g|webp|gif)$/i,
};
export const extensionValida = (carpeta: (typeof CARPETAS)[number], nombre: string) => EXT_OK[carpeta].test(nombre);

export function archivosDe(slug: string, carpeta: (typeof CARPETAS)[number]): string[] {
  return fs
    .readdirSync(carpetaMarca(slug, carpeta))
    .filter((f) => EXT_OK[carpeta].test(f))
    .sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
}

type RefExport = { archivo: string; red: string; tema: string; tipo: string; tono: string; estructura: string; texto: string };

/** marca.md + archivos + análisis de las referencias. Sin posts ni datos de uso. */
export async function exportarMarca(slug: string): Promise<Buffer> {
  const b = await getBrand(slug);
  if (!b) throw new Error("Marca no encontrada.");
  const entradas: Entrada[] = [{ nombre: "marca.md", datos: Buffer.from(toMarkdown(await leerDoc(b,true)), "utf8") }];
  for (const c of CARPETAS) for (const f of archivosDe(slug, c)) entradas.push({ nombre: `${c}/${f}`, datos: fs.readFileSync(path.join(carpetaMarca(slug, c), f)) });
  const refs = await all<RefExport>("SELECT archivo, red, tema, tipo, tono, estructura, texto FROM refs WHERE brand_id = ? AND analizado = 1 ORDER BY id", b.id);
  if (refs.length) entradas.push({ nombre: "referencias.json", datos: Buffer.from(JSON.stringify(refs, null, 2), "utf8") });
  return zip(entradas);
}

/** Importa un paquete .zip o un marca.md suelto. Importar de nuevo actualiza la marca y conserva sus posts. */
export async function importarMarca(archivo: Buffer): Promise<{ slug: string; nueva: boolean; archivos: number; }> {
  if (!esZip(archivo)) return { ...(await guardarDoc(parseMarkdown(archivo.toString("utf8")))), archivos: 0 };
  const entradas = leerZip(archivo);
  // El zip puede traer todo dentro de una carpeta (así lo comprime Finder).
  const rutaMd = [...entradas.keys()].filter((k) => /(^|\/)marca\.md$/.test(k)).sort((a, b) => a.length - b.length)[0];
  if (!rutaMd) throw new Error("El .zip no trae un archivo marca.md.");
  const raiz = rutaMd.slice(0, -"marca.md".length);
  const r = await guardarDoc(parseMarkdown(entradas.get(rutaMd)!.toString("utf8")));
  const b = (await getBrand(r.slug))!;
  let n = 0;
  for (const [nombre, datos] of entradas) {
    if (!nombre.startsWith(raiz)) continue;
    const [carpeta, ...resto] = nombre.slice(raiz.length).split("/");
    const c = CARPETAS.find((x) => x === carpeta);
    if (!c || resto.length !== 1 || !EXT_OK[c].test(resto[0])) continue;
    const f = nombreSeguro(resto[0]);
    fs.writeFileSync(path.join(carpetaMarca(r.slug, c), f), datos);
    if (c === "referencias") await run("INSERT OR IGNORE INTO refs (brand_id, archivo) VALUES (?, ?)", b.id, f);
    n++;
  }
  const refs = entradas.get(`${raiz}referencias.json`);
  if (refs) {
    try {
      for (const x of z.array(z.object({ archivo: z.string(), red: z.string(), tema: z.string(), tipo: z.string(), tono: z.string(), estructura: z.string(), texto: z.string() })).parse(JSON.parse(refs.toString("utf8")))) {
        await run("UPDATE refs SET analizado = 1, red = ?, tema = ?, tipo = ?, tono = ?, estructura = ?, texto = ?, error = NULL WHERE brand_id = ? AND archivo = ?", x.red, x.tema, x.tipo, x.tono, x.estructura, x.texto, b.id, nombreSeguro(x.archivo));
      }
    } catch {
      /* análisis ilegible: las referencias quedan sin analizar y se pueden volver a leer */
    }
  }
  return { ...r, archivos: n };
}

export async function borrarMarca(slug: string) {
  const b = await getBrand(slug);
  if (!b) return;
  const posts = await all<{ id: number }>("SELECT id FROM posts WHERE brand_id = ?", b.id);
  await run("DELETE FROM brands WHERE id = ?", b.id);
  for (const p of posts) fs.rmSync(path.join(dataDir(), "posts", String(p.id)), { recursive: true, force: true });
  fs.rmSync(path.join(dataDir(), "marcas", slug), { recursive: true, force: true });
}
