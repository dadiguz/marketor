import { quienSiHay } from "@/lib/sesion";
import { guardarProgreso, hechosDe, leerProgreso, type CambioTutorial } from "@/lib/tutorial";

/** Tutorial guiado: el avance de la persona y lo que ya hizo de verdad. Los agentes no tienen tutorial. */
async function persona() {
  const yo = await quienSiHay();
  if (!yo) return { negado: Response.json({ error: "Inicia sesión." }, { status: 401 }) };
  if (yo.tipo !== "persona") return { negado: Response.json({ error: "El tutorial es para personas." }, { status: 403 }) };
  return { yo };
}

const NO_CACHE = { headers: { "Cache-Control": "no-store" } };

export async function GET() {
  const { yo, negado } = await persona();
  if (negado) return negado;
  const progreso = await leerProgreso(yo.id);
  return Response.json({ progreso, hechos: await hechosDe(yo.id, progreso) }, NO_CACHE);
}

/** Guarda el paso, el estado (activo, pausado, terminado, saltado) y la marca, el topic y el post del tutorial. */
export async function POST(req: Request) {
  const { yo, negado } = await persona();
  if (negado) return negado;
  if (req.headers.get("sec-fetch-site") !== "same-origin") return new Response(null, { status: 403 });
  const cambio = (await req.json().catch(() => ({}))) as CambioTutorial;
  const progreso = await guardarProgreso(yo.id, cambio);
  return Response.json({ progreso, hechos: await hechosDe(yo.id, progreso) }, NO_CACHE);
}
