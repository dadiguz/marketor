import { all, get, run } from "./db";
import { deleteSecret } from "./secrets";
import { conexionDe, MetaError, probarCuentaMeta, publicarEnMeta, puedePublicarMeta, type Conexion } from "./meta";
import { conexionLinkedIn, diasRestantes, probarCuentaLinkedIn, publicarEnLinkedIn, seRenueva, type ConexionLinkedIn } from "./linkedin";
import type { Post } from "./posts";
import { REDES, type Red } from "./marca";

/**
 * Cuentas de redes de todos los proveedores: Meta (una página de Facebook con su Instagram) y LinkedIn
 * (un perfil o una página de empresa). Cada marca usa a lo más una cuenta por proveedor.
 */
export type Proveedor = "meta" | "linkedin";
export const PROVEEDORES: Record<Proveedor, string> = { meta: "Facebook e Instagram", linkedin: "LinkedIn" };
export const esProveedor = (x: unknown): x is Proveedor => x === "meta" || x === "linkedin";

export type Cuenta = {
  id: number; proveedor: Proveedor; tipo: string | null; nombre: string; externo_id: string; ig_usuario: string | null; foto: string | null;
  vence_en: string | null; renovable_hasta: string | null; ultimo_error: string | null; conectado_en: string;
  marcas: string | null; creador_nombre: string | null; creador_foto: string | null;
};

/** Las cuentas conectadas (de un proveedor o de todos), con las marcas que las usan. */
export const listarCuentas = (proveedor?: Proveedor) =>
  all<Cuenta>(
    `SELECT c.id, c.proveedor, c.tipo, c.nombre, c.externo_id, c.ig_usuario, c.foto, c.vence_en, c.renovable_hasta, c.ultimo_error, c.conectado_en,
       u.nombre AS creador_nombre, u.foto AS creador_foto,
       (SELECT group_concat(b.nombre, ', ') FROM brand_cuentas bc JOIN brands b ON b.id = bc.brand_id WHERE bc.cuenta_id = c.id) AS marcas
     FROM cuentas c LEFT JOIN usuarios u ON u.id = c.creado_por_id${proveedor ? " WHERE c.proveedor = ?" : ""} ORDER BY c.proveedor DESC, c.nombre`,
    ...(proveedor ? [proveedor] : []),
  );

/** Las marcas, con el nombre de la cuenta que usa cada una por proveedor (para "Usar en {marca}"). */
export async function marcasYSusCuentas(): Promise<{ slug: string; nombre: string; meta: string | null; linkedin: string | null }[]> {
  return all(
    `SELECT b.slug, b.nombre,
       (SELECT c.nombre FROM brand_cuentas bc JOIN cuentas c ON c.id = bc.cuenta_id WHERE bc.brand_id = b.id AND bc.proveedor = 'meta') AS meta,
       (SELECT c.nombre FROM brand_cuentas bc JOIN cuentas c ON c.id = bc.cuenta_id WHERE bc.brand_id = b.id AND bc.proveedor = 'linkedin') AS linkedin
     FROM brands b ORDER BY b.nombre`,
  );
}

export const proveedorDe = async (id: number): Promise<Proveedor | null> => {
  const p = (await get<{ proveedor: string }>("SELECT proveedor FROM cuentas WHERE id = ?", id))?.proveedor;
  return esProveedor(p) ? p : null;
};

/**
 * La marca usa esta cuenta (su proveedor sale de la cuenta) o ninguna de ese proveedor (con null).
 * Si cambia la cuenta, la publicación automática empieza apagada.
 */
export async function asignarCuenta(brandId: number, cuentaId: number | null, proveedor: Proveedor = "meta") {
  if (!cuentaId) {
    await run("DELETE FROM brand_cuentas WHERE brand_id = ? AND proveedor = ?", brandId, proveedor);
    return;
  }
  const p = await proveedorDe(cuentaId);
  if (!p) throw new Error("Esa cuenta ya no existe.");
  await run(
    `INSERT INTO brand_cuentas (brand_id, proveedor, cuenta_id, auto_json) VALUES (?, ?, ?, '{}')
     ON CONFLICT (brand_id, proveedor) DO UPDATE SET cuenta_id = excluded.cuenta_id, auto_json = CASE WHEN brand_cuentas.cuenta_id = excluded.cuenta_id THEN brand_cuentas.auto_json ELSE '{}' END`,
    brandId, p, cuentaId,
  );
}

/** Quita una cuenta y sus tokens. Solo si ninguna marca la usa. */
export async function quitarCuenta(id: number): Promise<boolean> {
  if (await get("SELECT 1 FROM brand_cuentas WHERE cuenta_id = ?", id)) return false;
  await deleteSecret(`cuenta:${id}`);
  await run("DELETE FROM cuentas WHERE id = ?", id);
  return true;
}

/** Comprueba que la cuenta sigue respondiendo en su red; guarda el error si no. Null si funciona. */
export async function probarCuenta(id: number): Promise<string | null> {
  return (await proveedorDe(id)) === "linkedin" ? probarCuentaLinkedIn(id) : probarCuentaMeta(id);
}

/* ---------- Lo conectado de una marca ---------- */

export type Conexiones = { meta: Conexion | null; linkedin: ConexionLinkedIn | null };

export async function conexionesDe(brandId: number): Promise<Conexiones> {
  const [meta, linkedin] = await Promise.all([conexionDe(brandId), conexionLinkedIn(brandId)]);
  return { meta, linkedin };
}

/** ¿Se puede publicar en esta red con lo conectado? */
export function puedePublicar(c: Conexiones | null, red: Red | string): boolean {
  if (!c) return false;
  if (red === "linkedin") return !!c.linkedin;
  return puedePublicarMeta(c.meta, red);
}

/** ¿La marca publica sola en esta red? (publicación automática encendida y cuenta conectada) */
export function autoEn(c: Conexiones | null, red: Red | string): boolean {
  if (!c || !puedePublicar(c, red)) return false;
  if (red === "linkedin") return !!c.linkedin?.auto.linkedin;
  return (red === "facebook" || red === "instagram") && !!c.meta?.auto[red];
}

/**
 * Por qué un post aprobado y agendado de esa red saldría solo o no:
 * `sin_cuenta` (la marca no tiene cuenta asignada para esa red), `sin_ig` (la cuenta de Meta no tiene Instagram ligado),
 * `vencida` (el token de LinkedIn venció y no se renueva solo), `auto_apagado` (hay cuenta, pero la publicación automática
 * de esa red está apagada), `sin_soporte` (Marketor no publica en esa red) u `ok`.
 */
export type EstadoPublicacion = "ok" | "sin_cuenta" | "sin_ig" | "auto_apagado" | "vencida" | "sin_soporte";

export function estadoPublicacion(c: Conexiones | null, red: Red | string): EstadoPublicacion {
  if (red === "linkedin") {
    const li = c?.linkedin;
    if (!li) return "sin_cuenta";
    if ((diasRestantes(li.venceEn) ?? 0) < 0 && !seRenueva(li.renovableHasta)) return "vencida";
    return li.auto.linkedin ? "ok" : "auto_apagado";
  }
  if (red !== "facebook" && red !== "instagram") return "sin_soporte";
  if (!c?.meta) return "sin_cuenta";
  if (red === "instagram" && !c.meta.igUsuario) return "sin_ig";
  return c.meta.auto[red] ? "ok" : "auto_apagado";
}

/** Se puede pulsar "Publicar ahora": hay cuenta para esa red y su token no venció. */
export const publicable = (c: Conexiones | null, red: Red | string) => puedePublicar(c, red) && estadoPublicacion(c, red) !== "vencida";

/** Con qué cuenta sale en esa red ("Página X", "@usuario"), para avisar antes de publicar. */
export function cuentaPara(c: Conexiones | null, red: Red | string): string | null {
  if (red === "linkedin") return c?.linkedin?.nombre ?? null;
  if (red === "instagram") return c?.meta?.igUsuario ? `@${c.meta.igUsuario}` : null;
  if (red === "facebook") return c?.meta?.pagina ?? null;
  return null;
}

/** Aviso corto de por qué no saldrá solo, con dónde arreglarlo. Null si sale solo. */
export type AvisoPublicacion = { texto: string; enlace: { href: string; label: string } | null };

export function avisoPublicacion(estado: EstadoPublicacion, marca: { slug: string; nombre: string }, red: Red | string): AvisoPublicacion | null {
  const nombre = REDES[red as Red] ?? red;
  const ajustes = `/marcas/${marca.slug}/marca#${red === "linkedin" ? "linkedin" : "meta"}`;
  switch (estado) {
    case "ok":
      return null;
    case "sin_cuenta":
      return { texto: `No se publicará solo: ${marca.nombre} no tiene cuenta de ${nombre} asignada.`, enlace: { href: ajustes, label: "Asignarla en Marca y redes" } };
    case "sin_ig":
      return { texto: `No se publicará solo: la cuenta de Facebook de ${marca.nombre} no tiene Instagram ligado.`, enlace: { href: "/cuentas", label: "Conecta o reconecta en Cuentas" } };
    case "auto_apagado":
      return { texto: `No se publicará solo: la publicación automática de ${nombre} está apagada.`, enlace: { href: ajustes, label: "Encenderla" } };
    case "vencida":
      return { texto: `No se publicará solo: la conexión de ${nombre} venció.`, enlace: { href: "/cuentas", label: "Conecta o reconecta en Cuentas" } };
    case "sin_soporte":
      return { texto: `No se publicará solo: Marketor no publica en ${nombre}. Descarga el paquete y publícalo a mano.`, enlace: null };
  }
}

/** El aviso de un post aprobado con fecha que no saldrá solo (null si sale solo o no está agendado). */
export function avisoDePost(p: Pick<Post, "estado" | "fecha" | "red">, c: Conexiones | null, marca: { slug: string; nombre: string }): AvisoPublicacion | null {
  if (p.estado !== "aprobado" || !p.fecha) return null;
  return avisoPublicacion(estadoPublicacion(c, p.red), marca, p.red);
}

/** Redes con publicación automática encendida. */
export const redesAuto = (c: Conexiones | null): Red[] => (["facebook", "instagram", "linkedin"] as Red[]).filter((r) => autoEn(c, r));

/** Publica el post en la red que le toca y devuelve el enlace a la publicación. */
export async function publicarEnRed(slug: string, p: Post): Promise<string> {
  if (p.red === "linkedin") return publicarEnLinkedIn(slug, p);
  if (p.red === "facebook" || p.red === "instagram") return publicarEnMeta(slug, p);
  throw new MetaError("Esta red todavía no tiene publicación automática.");
}
