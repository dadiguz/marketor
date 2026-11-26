import { PLANTILLA_MD } from "@/lib/marca";

/** Plantilla de marca.md para llenar e importar. */
export function GET() {
  return new Response(PLANTILLA_MD, { headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": 'attachment; filename="marca.md"' } });
}
