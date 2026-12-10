import { createHash } from "node:crypto";
import { get } from "./db";
import { kvJson, kvSet } from "./kv";
import { getSecret } from "./secrets";
import { validateApiKey } from "./llm";
import { revisionDe } from "./revision";

/**
 * Tutorial guiado: en qué paso va cada persona (tabla kv, clave `tutorial:<usuario_id>`) y lo que ya existe
 * de verdad (topic, post, fecha…) para que el tutorial avance solo cuando la acción se hizo.
 */
export type EstadoTutorial = "activo" | "pausado" | "terminado" | "saltado";

/** Lo más alto que había al elegir la marca: lo que se cree después cuenta como hecho en el tutorial. */
export type BaseTutorial = { topic: number; post: number; ref: number; ad: number; llave: number };

export type Progreso = {
  paso: string;
  estado: EstadoTutorial;
  marca: string | null;
  topic: number | null;
  post: number | null;
  base: BaseTutorial | null;
  actualizado: string;
};

export type PostTutorial = {
  id: number; titulo: string; red: string; estado: string; fecha: string | null; hora: string | null; imagenes: number; error: string | null;
  gol: boolean; revisado: boolean; propuestas: number; generando: boolean;
};

export type Hechos = {
  claude: "ok" | "falta" | "invalida" | "sin-conexion";
  marca: null | {
    slug: string;
    nombre: string;
    redes: number;
    topic: { id: number; titulo: string } | null;
    refsNuevas: number;
    post: PostTutorial | null;
    /** Último trabajo sobre el topic del tutorial (generar). */
    tarea: { estado: string; mensaje: string } | null;
    propuesta: { id: number; posts: number } | null;
    adNuevo: boolean;
  };
  llaveNueva: boolean;
};

const clave = (uid: number) => `tutorial:${uid}`;
const ESTADOS: EstadoTutorial[] = ["activo", "pausado", "terminado", "saltado"];

export const leerProgreso = (uid: number) => kvJson<Progreso>(clave(uid));

async function baseDe(brandId: number, uid: number): Promise<BaseTutorial> {
  const m = await get<BaseTutorial>(
    `SELECT (SELECT COALESCE(MAX(id), 0) FROM topics WHERE brand_id = ?) AS topic,
            (SELECT COALESCE(MAX(id), 0) FROM posts WHERE brand_id = ?) AS post,
            (SELECT COALESCE(MAX(id), 0) FROM refs WHERE brand_id = ?) AS ref,
            (SELECT COALESCE(MAX(id), 0) FROM ads WHERE brand_id = ?) AS ad,
            (SELECT COALESCE(MAX(id), 0) FROM api_keys WHERE creado_por_id = ?) AS llave`,
    brandId, brandId, brandId, brandId, uid,
  );
  return { topic: Number(m?.topic ?? 0), post: Number(m?.post ?? 0), ref: Number(m?.ref ?? 0), ad: Number(m?.ad ?? 0), llave: Number(m?.llave ?? 0) };
}

export type CambioTutorial = { paso?: string; estado?: string; marca?: string | null; topic?: number | null; post?: number | null; reiniciar?: boolean };

/** Guarda el avance. Cambiar de marca toma una base nueva y olvida el topic y el post del tutorial. */
export async function guardarProgreso(uid: number, c: CambioTutorial): Promise<Progreso> {
  const previo = c.reiniciar ? null : await leerProgreso(uid);
  const p: Progreso = previo ?? { paso: "bienvenida", estado: "activo", marca: null, topic: null, post: null, base: null, actualizado: "" };
  if (typeof c.paso === "string" && /^[a-z-]{2,30}$/.test(c.paso)) p.paso = c.paso;
  if (typeof c.estado === "string" && ESTADOS.includes(c.estado as EstadoTutorial)) p.estado = c.estado as EstadoTutorial;
  if (c.marca !== undefined && c.marca !== p.marca) {
    const b = c.marca ? await get<{ id: number; slug: string }>("SELECT id, slug FROM brands WHERE slug = ?", c.marca) : undefined;
    p.marca = b?.slug ?? null;
    p.base = b ? await baseDe(b.id, uid) : null;
    p.topic = null;
    p.post = null;
  }
  if (c.topic !== undefined) p.topic = Number.isInteger(c.topic) ? c.topic : null;
  if (c.post !== undefined) p.post = Number.isInteger(c.post) ? c.post : null;
  p.actualizado = new Date().toISOString();
  await kvSet(clave(uid), JSON.stringify(p));
  return p;
}

/** La llave de Claude se prueba de verdad (listar modelos no gasta tokens) y se recuerda unos minutos. */
const pruebas = new Map<string, { r: Hechos["claude"]; t: number }>();
async function estadoClaude(): Promise<Hechos["claude"]> {
  const key = await getSecret("anthropic_api_key");
  if (!key) return "falta";
  const h = createHash("sha256").update(key).digest("hex");
  const previa = pruebas.get(h);
  if (previa && Date.now() - previa.t < 10 * 60_000) return previa.r;
  const v = await validateApiKey(key);
  const r: Hechos["claude"] = v.ok ? "ok" : /conexión/i.test(v.error) ? "sin-conexion" : "invalida";
  pruebas.clear();
  pruebas.set(h, { r, t: Date.now() });
  return r;
}

export async function hechosDe(uid: number, p: Progreso | null): Promise<Hechos> {
  const claude = await estadoClaude();
  const llaveNueva = !!(p?.base && (await get("SELECT 1 FROM api_keys WHERE creado_por_id = ? AND id > ?", uid, p.base.llave)));
  const b = p?.marca ? await get<{ id: number; slug: string; nombre: string }>("SELECT id, slug, nombre FROM brands WHERE slug = ?", p.marca) : undefined;
  if (!b || !p?.base) return { claude, marca: null, llaveNueva };
  const base = p.base;

  // El topic del tutorial: el que ya se guardó o el más nuevo creado después de elegir la marca.
  const topic =
    (p.topic ? await get<{ id: number; titulo: string }>("SELECT id, titulo FROM topics WHERE id = ? AND brand_id = ?", p.topic, b.id) : undefined) ??
    (await get<{ id: number; titulo: string }>("SELECT id, titulo FROM topics WHERE brand_id = ? AND id > ? ORDER BY id DESC LIMIT 1", b.id, base.topic));

  // El post: el guardado, o el primero que salió del topic, o el primero nuevo fuera de una propuesta.
  type Fila = { id: number; titulo: string; red: string; estado: string; fecha: string | null; hora: string | null; imagenes: number; error: string | null; gol: number; revision_json: string | null };
  const cols = "id, titulo, red, estado, fecha, hora, imagenes, error, gol, revision_json";
  const fila =
    (p.post ? await get<Fila>(`SELECT ${cols} FROM posts WHERE id = ? AND brand_id = ?`, p.post, b.id) : undefined) ??
    (topic ? await get<Fila>(`SELECT ${cols} FROM posts WHERE brand_id = ? AND topic_id = ? AND id > ? ORDER BY id LIMIT 1`, b.id, topic.id, base.post) : undefined) ??
    (await get<Fila>(`SELECT ${cols} FROM posts WHERE brand_id = ? AND id > ? AND propuesta_id IS NULL ORDER BY id LIMIT 1`, b.id, base.post));
  const rev = fila ? revisionDe(fila.revision_json) : null;
  const post: PostTutorial | null = fila
    ? {
        id: fila.id, titulo: fila.titulo, red: fila.red, estado: fila.estado, fecha: fila.fecha, hora: fila.hora, imagenes: fila.imagenes, error: fila.error,
        gol: !!fila.gol, revisado: !!rev && !rev.error, propuestas: rev?.propuestas?.filter((x) => x.estado === "pendiente").length ?? 0, generando: fila.estado === "generando",
      }
    : null;

  const [refs, tarea, propuesta, ad] = await Promise.all([
    get<{ n: number }>("SELECT COUNT(*) AS n FROM refs WHERE brand_id = ? AND id > ?", b.id, base.ref),
    topic ? get<{ estado: string; mensaje: string }>("SELECT estado, mensaje FROM tareas WHERE recurso = ? ORDER BY id DESC LIMIT 1", `topic:${topic.id}`) : Promise.resolve(undefined),
    get<{ id: number; posts: number }>("SELECT pr.id, (SELECT COUNT(*) FROM posts x WHERE x.propuesta_id = pr.id) AS posts FROM propuestas pr WHERE pr.brand_id = ? AND pr.estado = 'abierta' ORDER BY pr.id DESC LIMIT 1", b.id),
    get("SELECT 1 FROM ads WHERE brand_id = ? AND id > ?", b.id, base.ad),
  ]);
  const redes = await get<{ n: number }>("SELECT COUNT(*) AS n FROM networks WHERE brand_id = ? AND activa = 1", b.id).catch(() => ({ n: 0 }));

  return {
    claude,
    llaveNueva,
    marca: {
      slug: b.slug,
      nombre: b.nombre,
      redes: Number(redes?.n ?? 0),
      topic: topic ?? null,
      refsNuevas: Number(refs?.n ?? 0),
      post,
      tarea: tarea ?? null,
      propuesta: propuesta ? { id: propuesta.id, posts: Number(propuesta.posts) } : null,
      adNuevo: !!ad,
    },
  };
}
