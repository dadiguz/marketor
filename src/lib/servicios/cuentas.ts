import { all, get } from "../db";
import type { Brand } from "../marca";
import { hayAlmacen } from "../almacen";
import { asignarCuenta, conexionesDe, listarCuentas, permisosEstadisticas, probarCuenta, puedePublicar, type PermisosEstadisticas, type Proveedor } from "../cuentas";
import { guardarAuto } from "../meta";
import { diasRestantes, guardarAutoLinkedIn, seRenueva } from "../linkedin";
import { auditar, ErrorServicio, SIN_PUBLICAR, type Quien } from "./comun";

/**
 * Cuentas de redes (Facebook e Instagram por Meta, y LinkedIn): listar, probar, asignar a una marca y la publicación
 * automática. Conectar o quitar cuentas pide tokens o iniciar sesión en la red y se queda en pantalla. Asignar la cuenta
 * y la publicación automática deciden qué sale solo en una red: piden el permiso de publicar.
 */

export type PublicacionAuto = { facebook: boolean; instagram: boolean; linkedin: boolean };

/** Las cuentas conectadas, sin tokens, con las marcas que las usan. */
export async function listarCuentasApi() {
  const marcas = await all<{ cuenta_id: number; slug: string; nombre: string }>(
    "SELECT bc.cuenta_id, b.slug, b.nombre FROM brand_cuentas bc JOIN brands b ON b.id = bc.brand_id ORDER BY b.nombre",
  );
  return (await listarCuentas()).map((c) => ({
    id: c.id,
    proveedor: c.proveedor,
    tipo: c.tipo ?? (c.proveedor === "meta" ? "pagina" : null),
    nombre: c.nombre,
    pagina_id: c.proveedor === "meta" ? c.externo_id : null,
    urn: c.proveedor === "linkedin" ? c.externo_id : null,
    instagram: c.ig_usuario,
    foto: c.foto,
    vence_en: c.vence_en,
    dias_para_vencer: diasRestantes(c.vence_en),
    se_renueva: c.proveedor === "linkedin" ? seRenueva(c.renovable_hasta) : null,
    ultimo_error: c.ultimo_error,
    conectado_en: c.conectado_en,
    conectada_por: c.creador_nombre,
    marcas: marcas.filter((m) => m.cuenta_id === c.id).map((m) => ({ slug: m.slug, nombre: m.nombre })),
  }));
}

const existe = async (id: number) => !!(await get("SELECT 1 FROM cuentas WHERE id = ?", id));

/**
 * Comprueba que la cuenta sigue respondiendo (guarda el error si no): `error` es null si funciona. En Meta dice además
 * si el token tiene los permisos de estadísticas (read_insights e instagram_manage_insights).
 */
export async function probarCuentaDe(yo: Quien, id: number): Promise<{ error: string | null; permisos: PermisosEstadisticas | null }> {
  if (!(await existe(id))) throw new ErrorServicio("Cuenta no encontrada.", 404);
  const error = await probarCuenta(id);
  const permisos = error ? null : await permisosEstadisticas(id);
  await auditar(yo, "cuenta_probada", `${id}: ${error ? "falla" : "ok"}${permisos ? `, read_insights ${permisos.read_insights === null ? "?" : permisos.read_insights ? "sí" : "no"}` : ""}`);
  return { error, permisos };
}

/** El aviso de permisos de estadísticas para la persona, o null si los tiene todos (o no aplica). */
export function avisoPermisos(p: PermisosEstadisticas | null): string | null {
  if (!p) return null;
  if (p.read_insights === null) return "No se pudo saber si el token tiene read_insights.";
  const faltan = [p.read_insights ? null : "read_insights", p.instagram_manage_insights === false ? "instagram_manage_insights" : null].filter(Boolean);
  if (!faltan.length) return null;
  return `El token no tiene ${faltan.join(" ni ")}: sin ${faltan.length > 1 ? "ellos" : "él"} no se leen el alcance, las vistas ni los clics. Reconecta la cuenta pidiéndolo${faltan.length > 1 ? "s" : ""} en el Explorador de la Graph API.`;
}

const exigirPublicar = (yo: Quien, que: string) => {
  if (!yo.puedePublicar) throw new ErrorServicio(`${SIN_PUBLICAR} ${que}`, 403);
};

/**
 * La marca usa esta cuenta (del proveedor de la cuenta) o ninguna de `proveedor` (con null). La publicación automática
 * empieza apagada si cambia la cuenta.
 */
export async function asignarCuentaDe(yo: Quien, b: Brand, cuentaId: number | null, proveedor: Proveedor = "meta") {
  exigirPublicar(yo, "Cambiar la cuenta de una marca lo pide.");
  if (cuentaId && !(await existe(cuentaId))) throw new ErrorServicio("Esa cuenta ya no existe.");
  await asignarCuenta(b.id, cuentaId, proveedor);
  await auditar(yo, "cuenta_asignada", `${b.slug}: ${cuentaId ?? `ninguna (${proveedor})`}`);
}

/**
 * Enciende o apaga la publicación automática por red (lo que no viene se queda). Cada red solo se enciende si la marca
 * tiene cuenta para ella; Instagram además necesita la cuenta vinculada y dónde subir las imágenes. Devuelve cómo quedó.
 */
export async function guardarPublicacionDe(yo: Quien, b: Brand, pedido: Partial<PublicacionAuto>): Promise<PublicacionAuto> {
  exigirPublicar(yo, "La publicación automática lo pide.");
  const c = await conexionesDe(b.id);
  const pideMeta = pedido.facebook !== undefined || pedido.instagram !== undefined;
  if (!c.meta && !c.linkedin) throw new ErrorServicio("Primero conecta la cuenta.", 409);
  if (pideMeta && !c.meta && (pedido.facebook || pedido.instagram)) throw new ErrorServicio("Primero asigna una cuenta de Facebook e Instagram a la marca.", 409);
  if (pedido.linkedin && !c.linkedin) throw new ErrorServicio("Primero asigna una cuenta de LinkedIn a la marca.", 409);
  const auto: PublicacionAuto = {
    facebook: !!c.meta && (pedido.facebook ?? c.meta.auto.facebook),
    instagram: !!c.meta && (pedido.instagram ?? c.meta.auto.instagram) && puedePublicar(c, "instagram"),
    linkedin: !!c.linkedin && (pedido.linkedin ?? c.linkedin.auto.linkedin),
  };
  if (auto.instagram && !c.meta?.auto.instagram && !(await hayAlmacen())) throw new ErrorServicio("Para publicar solo en Instagram la app debe estar en un dominio público con https, o tener el token de Vercel Blob en Ajustes.", 409);
  if (c.meta) await guardarAuto(b.id, { facebook: auto.facebook, instagram: auto.instagram });
  if (c.linkedin) await guardarAutoLinkedIn(b.id, { linkedin: auto.linkedin });
  const si = (x: boolean) => (x ? "sí" : "no");
  await auditar(yo, "publicacion_automatica", `${b.slug}: facebook ${si(auto.facebook)}, instagram ${si(auto.instagram)}, linkedin ${si(auto.linkedin)}`);
  return auto;
}
