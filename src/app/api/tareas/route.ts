import { exigirSesion } from "@/lib/sesion";
import { cerrarTarea, tareasVisibles } from "@/lib/tareas";

/** Trabajos en segundo plano, para el aviso flotante. */
export async function GET() {
  const negado = await exigirSesion();
  if (negado) return negado;
  return Response.json(await tareasVisibles(), { headers: { "Cache-Control": "no-store" } });
}

/** Cierra el aviso de un trabajo terminado. Solo se acepta desde la propia app. */
export async function POST(req: Request) {
  const negado = await exigirSesion();
  if (negado) return negado;
  if (req.headers.get("sec-fetch-site") !== "same-origin") return new Response(null, { status: 403 });
  const { id } = (await req.json().catch(() => ({}))) as { id?: number };
  if (Number.isInteger(id)) await cerrarTarea(id!);
  return Response.json(await tareasVisibles());
}
