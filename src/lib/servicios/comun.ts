import type { z } from "zod";
import { get, run } from "../db";
import { getBrand, type Brand } from "../marca";
import { getSecret } from "../secrets";
import { mensajeOcupado, ocupado, Ocupado } from "../tareas";
import type { Autor } from "../sesion";

/**
 * Lo que comparten la pantalla (acciones) y la API (/api/v1). Cada servicio recibe quién lo hace;
 * los errores de negocio son ErrorServicio: un mensaje para mostrar tal cual y su código HTTP.
 */
export class ErrorServicio extends Error {
  constructor(
    message: string,
    public status: 403 | 404 | 409 | 422 = 422,
  ) {
    super(message);
  }
}

/**
 * Quién hace algo. `agente`: entró con una llave de API. `puedePublicar`: puede hacer que algo salga en
 * una red sin que una persona intervenga (las personas siempre; las llaves solo con el permiso "publicar").
 */
export type Quien = Autor & { agente: boolean; puedePublicar: boolean };

/** Una persona en la pantalla: siempre puede publicar. */
export const persona = (a: Autor): Quien => ({ nombre: a.nombre, id: a.id, agente: false, puedePublicar: true });

/** Constancia de una acción, ligada a quien la hizo. */
export const auditar = (u: Autor, que: string, detalle = "") =>
  run("INSERT INTO audit_log (quien, que, detalle, usuario_id) VALUES (?, ?, ?, ?)", u.nombre, que, detalle, u.id);

/** Valida con zod; el primer problema sale como 422 ("campo: mensaje"). */
export function validar<T extends z.ZodType>(esquema: T, datos: unknown): z.output<T> {
  const r = esquema.safeParse(datos);
  if (r.success) return r.data;
  const i = r.error.issues[0];
  throw new ErrorServicio(`${i.path.length ? `${i.path.join(".")}: ` : ""}${i.message}`);
}

export async function marcaOError(slug: string): Promise<Brand> {
  const b = await getBrand(slug);
  if (!b) throw new ErrorServicio("Marca no encontrada.", 404);
  return b;
}

export async function marcaPorId(id: number): Promise<Brand> {
  const b = await get<Brand>("SELECT * FROM brands WHERE id = ?", id);
  if (!b) throw new ErrorServicio("Marca no encontrada.", 404);
  return b;
}

export const SIN_LLAVE = "Falta conectar Claude. Pega tu API key en Ajustes y vuelve a intentarlo.";

/** Lo que usa Claude necesita la llave: 409 (falta configurar) si no está. */
export async function exigirClaude() {
  if (!(await getSecret("anthropic_api_key"))) throw new ErrorServicio(SIN_LLAVE, 409);
}

/** 409 si Claude está trabajando sobre esto ("post:12", "ad:3"). */
export async function noOcupado(clave: string) {
  const o = await ocupado(clave);
  if (o) throw new ErrorServicio(mensajeOcupado(o), 409);
}

/** Convierte el Ocupado de `lanzar` en un 409. */
export async function conOcupado<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Ocupado) throw new ErrorServicio(e.message, 409);
    throw e;
  }
}

export const SIN_PUBLICAR = "La llave no tiene permiso para publicar.";

/** Texto corto de cuánto hace: "hace menos de un minuto", "hace 5 min", "hace 2 h". */
export function hace(minutos: number): string {
  if (minutos < 1) return "hace menos de un minuto";
  if (minutos < 60) return `hace ${minutos} min`;
  if (minutos < 48 * 60) return `hace ${Math.round(minutos / 60)} h`;
  return `hace ${Math.round(minutos / 1440)} días`;
}
