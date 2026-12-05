import { exigirSesion } from "@/lib/sesion";
import fs from "node:fs";
import path from "node:path";
import { connection } from "next/server";
import { extensionValida, getBrand } from "@/lib/marca";
import { carpetaMarca } from "@/lib/paths";
import { guardarRef } from "@/lib/referencias";
import { nombreSeguro } from "@/lib/text";
import { ajeno, mismoOrigen } from "@/lib/origen";

const CARPETAS = ["logos", "fotos", "fuentes", "referencias"] as const;

/** Sube archivos a una carpeta de la marca. En logos, el campo "como" fija el nombre (logo, logo-claro, isotipo). */
export async function POST(req: Request, ctx: RouteContext<"/api/marcas/[slug]/archivos">) {
  const negado = await exigirSesion();
  if (negado) return negado;
  await connection();
  if (!mismoOrigen(req)) return ajeno();
  const { slug } = await ctx.params;
  const b = await getBrand(slug);
  if (!b) return Response.json({ error: "Marca no encontrada." }, { status: 404 });
  const fd = await req.formData().catch(() => null);
  const carpeta = CARPETAS.find((c) => c === fd?.get("carpeta"));
  const archivos = (fd?.getAll("archivos") ?? []).filter((f): f is File => f instanceof File && f.size > 0);
  if (!carpeta || !archivos.length) return Response.json({ error: "Elige al menos un archivo." }, { status: 400 });
  const como = String(fd?.get("como") ?? "");
  let guardados = 0;
  const rechazados: string[] = [];
  for (const f of archivos) {
    const datos = Buffer.from(await f.arrayBuffer());
    if (carpeta === "referencias") {
      if (await guardarRef(b.id,slug,f.name,datos)) guardados++;
      else rechazados.push(f.name);
      continue;
    }
    if (!extensionValida(carpeta, f.name) || datos.length > 25_000_000) {
      rechazados.push(f.name);
      continue;
    }
    const dir = carpetaMarca(slug, carpeta);
    let nombre = nombreSeguro(f.name);
    if (carpeta === "logos" && ["logo", "logo-claro", "isotipo"].includes(como)) {
      // Un solo archivo por papel: se quita el anterior aunque tenga otra extensión.
      for (const x of fs.readdirSync(dir)) if (x.replace(/\.[a-z0-9]+$/i, "") === como) fs.rmSync(path.join(dir, x));
      nombre = como + nombre.slice(nombre.lastIndexOf("."));
    }
    fs.writeFileSync(path.join(dir, nombre), datos);
    guardados++;
  }
  return Response.json({ ok: true, guardados, rechazados });
}
