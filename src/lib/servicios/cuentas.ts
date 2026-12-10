import { all, get } from "../db";
import type { Brand } from "../marca";
import { hayAlmacen } from "../almacen";
import { asignarCuenta, conexionDe, guardarAuto, listarCuentas, probarCuenta, puedePublicar, type Conexion } from "../meta";
import { auditar, ErrorServicio, SIN_PUBLICAR, type Quien } from "./comun";

/**
 * Cuentas de redes (Facebook e Instagram): listar, probar, asignar a una marca y la publicación automática.
 * Conectar o quitar cuentas pide tokens de Meta y se queda en pantalla. Asignar la cuenta y la publicación
 * automática deciden qué sale solo en una red: piden el permiso de publicar.
 */

/** Las cuentas conectadas, sin tokens, con las marcas que las usan. */
export async function listarCuentasApi() {
  const marcas = await all<{ cuenta_id: number; slug: string; nombre: string; auto_json: string }>(
    "SELECT bc.cuenta_id, b.slug, b.nombre, bc.auto_json FROM brand_cuentas bc JOIN brands b ON b.id = bc.brand_id WHERE bc.proveedor = 'meta' ORDER BY b.nombre",
  );
  return (await listarCuentas()).map((c) => ({
    id: c.id,
    nombre: c.nombre,
    pagina_id: c.externo_id,
    instagram: c.ig_usuario,
    ultimo_error: c.ultimo_error,
    conectado_en: c.conectado_en,
    conectada_por: c.creador_nombre,
    marcas: marcas.filter((m) => m.cuenta_id === c.id).map((m) => ({ slug: m.slug, nombre: m.nombre })),
  }));
}

const existe = async (id: number) => !!(await get("SELECT 1 FROM cuentas WHERE id = ? AND proveedor = 'meta'", id));

/** Comprueba que la cuenta sigue respondiendo (guarda el error si no). Null si funciona. */
export async function probarCuentaDe(yo: Quien, id: number): Promise<string | null> {
  if (!(await existe(id))) throw new ErrorServicio("Cuenta no encontrada.", 404);
  const error = await probarCuenta(id);
  await auditar(yo, "cuenta_probada", `${id}: ${error ? "falla" : "ok"}`);
  return error;
}

const exigirPublicar = (yo: Quien, que: string) => {
  if (!yo.puedePublicar) throw new ErrorServicio(`${SIN_PUBLICAR} ${que}`, 403);
};

/** La marca usa esta cuenta (o ninguna). La publicación automática empieza apagada si cambia la cuenta. */
export async function asignarCuentaDe(yo: Quien, b: Brand, cuentaId: number | null) {
  exigirPublicar(yo, "Cambiar la cuenta de una marca lo pide.");
  if (cuentaId && !(await existe(cuentaId))) throw new ErrorServicio("Esa cuenta ya no existe.");
  await asignarCuenta(b.id, cuentaId);
  await auditar(yo, "cuenta_asignada", `${b.slug}: ${cuentaId ?? "ninguna"}`);
}

/**
 * Enciende o apaga la publicación automática por red (lo que no viene se queda). Instagram solo se enciende si la
 * cuenta tiene Instagram y hay dónde subir las imágenes. Devuelve cómo quedó.
 */
export async function guardarPublicacionDe(yo: Quien, b: Brand, pedido: { facebook?: boolean; instagram?: boolean }): Promise<Conexion["auto"]> {
  exigirPublicar(yo, "La publicación automática lo pide.");
  const c = await conexionDe(b.id);
  if (!c) throw new ErrorServicio("Primero conecta la cuenta.", 409);
  const auto = { facebook: pedido.facebook ?? c.auto.facebook, instagram: (pedido.instagram ?? c.auto.instagram) && puedePublicar(c, "instagram") };
  if (auto.instagram && !(await hayAlmacen())) throw new ErrorServicio("Para publicar solo en Instagram la app debe estar en un dominio público con https, o tener el token de Vercel Blob en Ajustes.", 409);
  await guardarAuto(b.id, auto);
  await auditar(yo, "publicacion_automatica", `${b.slug}: facebook ${auto.facebook ? "sí" : "no"}, instagram ${auto.instagram ? "sí" : "no"}`);
  return auto;
}
