import { getActor, type Actor } from "./actor";
import type { Permiso } from "./llaves";
import { comoUsuario } from "./quien";
import { ErrorServicio } from "./servicios/comun";
import { Ocupado, tareaApi } from "./tareas";

/**
 * Envoltura de cada ruta de /api/v1: autentica (llave mkt_ o sesión), revisa el permiso, corre a nombre de
 * quien llama (el consumo de Claude queda suyo) y responde en JSON. Los ErrorServicio salen con su código.
 */
export async function api(permiso: Permiso, fn: (actor: Actor) => Promise<unknown>, status = 200): Promise<Response> {
  const actor = await getActor();
  if (!actor) return Response.json({ error: "No autorizado. Usa Authorization: Bearer mkt_…" }, { status: 401 });
  if (!actor.permisos.includes(permiso)) return Response.json({ error: `La llave no tiene permiso para ${permiso}.` }, { status: 403 });
  try {
    const data = await comoUsuario(actor.id, () => fn(actor));
    if (data instanceof Response) return data;
    return Response.json(data ?? { ok: true }, { status, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof ErrorServicio) return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof Ocupado) return Response.json({ error: e.message }, { status: 409 });
    console.error("api/v1:", e);
    return Response.json({ error: "Error interno." }, { status: 500 });
  }
}

/** Id numérico de la ruta; si no lo es, 404. */
export async function idDe(params: Promise<{ id: string }>): Promise<number> {
  return numero((await params).id);
}

export function numero(raw: string): number {
  if (!/^\d{1,9}$/.test(raw)) throw new ErrorServicio("No encontrado.", 404);
  return Number(raw);
}

/** Cuerpo JSON (objeto). Vacío cuenta como {}. */
export async function cuerpo(req: Request): Promise<Record<string, unknown>> {
  const texto = await req.text();
  if (!texto.trim()) return {};
  let b: unknown;
  try {
    b = JSON.parse(texto);
  } catch {
    throw new ErrorServicio("El cuerpo debe ser JSON.");
  }
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new ErrorServicio("El cuerpo debe ser un objeto JSON.");
  return b as Record<string, unknown>;
}

export const bool = (v: string | null) => v === "1" || v === "true" || v === "si" || v === "sí";

/** Respuesta de algo que lanzó un trabajo (202): la tarea y cómo esperarla, más lo que ya se sabe. */
export async function conTarea(id: number, extra: Record<string, unknown> = {}) {
  return { ...extra, tarea: await tareaApi(id), esperar: `/api/v1/tareas/${id}?esperar=25` };
}
