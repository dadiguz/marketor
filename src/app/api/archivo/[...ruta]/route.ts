import { connection } from "next/server";
import { exigirSesion } from "@/lib/sesion";
import { servirArchivo } from "@/lib/archivo";

export async function GET(req: Request, ctx: RouteContext<"/api/archivo/[...ruta]">) {
  const negado = await exigirSesion();
  if (negado) return negado;
  await connection();
  return servirArchivo(req, (await ctx.params).ruta);
}
