import { connection } from "next/server";
import { exigirSesion } from "@/lib/sesion";
import { trabajoDePost } from "@/lib/trabajo";

/**
 * El trabajo de Claude sobre un post, para el modal «Construyendo» de su página. `?seguir=post` o `?seguir=tarea:12`
 * pide además cómo terminó lo que la página ya estaba mirando. Responde `null` si no hay nada.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/posts/[id]/trabajo">) {
  const negado = await exigirSesion();
  if (negado) return negado;
  await connection();
  const { id } = await ctx.params;
  if (!/^\d+$/.test(id)) return new Response("No encontrado", { status: 404 });
  const s = new URL(req.url).searchParams.get("seguir") ?? "";
  const seguir = s === "post" ? { clase: "post" as const, id: Number(id) } : /^tarea:\d+$/.test(s) ? { clase: "tarea" as const, id: Number(s.slice(6)) } : undefined;
  return Response.json(await trabajoDePost(Number(id), seguir), { headers: { "Cache-Control": "no-store" } });
}
