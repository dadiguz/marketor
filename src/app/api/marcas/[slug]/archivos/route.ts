import { connection } from "next/server";
import { exigirSesion, quien } from "@/lib/sesion";
import { ajeno, mismoOrigen } from "@/lib/origen";
import { ErrorServicio, marcaOError, persona } from "@/lib/servicios/comun";
import { subirArchivos } from "@/lib/servicios/marcas";

/** Sube archivos a una carpeta de la marca. En logos, el campo "como" fija el nombre (logo, logo-claro, isotipo). */
export async function POST(req: Request, ctx: RouteContext<"/api/marcas/[slug]/archivos">) {
  const negado = await exigirSesion();
  if (negado) return negado;
  await connection();
  if (!mismoOrigen(req)) return ajeno();
  try {
    const b = await marcaOError((await ctx.params).slug);
    const fd = await req.formData().catch(() => null);
    const archivos = await Promise.all(
      (fd?.getAll("archivos") ?? []).filter((f): f is File => f instanceof File && f.size > 0).map(async (f) => ({ nombre: f.name, datos: Buffer.from(await f.arrayBuffer()) })),
    );
    const r = await subirArchivos(persona(await quien()), b, String(fd?.get("carpeta") ?? ""), archivos, String(fd?.get("como") ?? ""));
    return Response.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof ErrorServicio) return Response.json({ error: e.message }, { status: e.status === 422 ? 400 : e.status });
    throw e;
  }
}
