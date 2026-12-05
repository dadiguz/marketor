import { exigirSesion } from "@/lib/sesion";
import { PLANTILLA_MD } from "@/lib/marca";

/** Plantilla de marca.md para llenar e importar. */
export async function GET() {
  const negado = await exigirSesion();
  if (negado) return negado;
  return new Response(PLANTILLA_MD, { headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": 'attachment; filename="marca.md"' } });
}
