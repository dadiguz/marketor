import { exigirSesion, quien } from "@/lib/sesion";
import { connection } from "next/server";
import { ajeno, mismoOrigen } from "@/lib/origen";
import { persona } from "@/lib/servicios/comun";
import { importarMarcaDe } from "@/lib/servicios/marcas";

/** Recibe el paquete .zip de una marca (o un marca.md suelto). Importar de nuevo actualiza la marca. */
export async function POST(req: Request) {
  const negado = await exigirSesion();
  if (negado) return negado;
  await connection();
  if (!mismoOrigen(req)) return ajeno();
  const fd = await req.formData().catch(() => null);
  const f = fd?.get("archivo");
  if (!(f instanceof File) || f.size === 0) return Response.json({ error: "Elige el .zip o el .md de la marca." }, { status: 400 });
  try {
    const r = await importarMarcaDe(persona(await quien()), Buffer.from(await f.arrayBuffer()));
    return Response.json({ ok: true, ...r });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
