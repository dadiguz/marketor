import fs from "node:fs";
import path from "node:path";
import { connection } from "next/server";
import { carpetaPublica } from "@/lib/almacen";

/**
 * Imagen temporal para que Instagram la descargue al publicar. Sin sesión: el nombre es al azar
 * (128 bits) y el archivo se borra en cuanto termina la publicación.
 */
export async function GET(_: Request, ctx: RouteContext<"/publico/[archivo]">) {
  await connection();
  const archivo = (await ctx.params).archivo;
  if (!/^[a-f0-9]{32}\.jpg$/.test(archivo)) return new Response("No encontrado", { status: 404 });
  const f = path.join(carpetaPublica(), archivo);
  if (!fs.existsSync(f)) return new Response("No encontrado", { status: 404 });
  return new Response(new Uint8Array(fs.readFileSync(f)), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
