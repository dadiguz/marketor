import { exigirSesion } from "@/lib/sesion";
import fs from "node:fs";
import { connection } from "next/server";
import { dentroDeDatos } from "@/lib/paths";

const TIPOS: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", pdf: "application/pdf",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf",
};
/** Solo archivos de marca, de posts y fotos de banco; nunca la base, los ajustes ni los secretos. */
const PERMITIDO = /^(marcas\/[a-z0-9-]+\/(logos|fotos|fuentes|referencias)\/[^/]+|posts\/\d+\/(\d+\.jpg|carrusel\.pdf)|stock\/[a-z0-9-]+\.jpg)$/;

export async function GET(_: Request, ctx: RouteContext<"/api/archivo/[...ruta]">) {
  const negado = await exigirSesion();
  if (negado) return negado;
  await connection();
  const rel = (await ctx.params).ruta.map(decodeURIComponent).join("/");
  const abs = PERMITIDO.test(rel) ? dentroDeDatos(rel) : null;
  const tipo = TIPOS[rel.split(".").pop()?.toLowerCase() ?? ""];
  if (!abs || !tipo || !fs.existsSync(abs)) return new Response("No encontrado", { status: 404 });
  return new Response(new Uint8Array(fs.readFileSync(abs)), {
    headers: {
      "Content-Type": tipo,
      "Cache-Control": "private, no-cache",
      // Un SVG subido no debe poder ejecutar scripts si se abre directo.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
