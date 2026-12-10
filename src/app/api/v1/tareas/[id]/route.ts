import { api, idDe } from "@/lib/api-v1";
import { tareaApi } from "@/lib/tareas";
import { ErrorServicio } from "@/lib/servicios/comun";

/** Un trabajo. Con ?esperar=N (hasta 25 s) espera a que termine antes de responder. */
export async function GET(req: Request, ctx: RouteContext<"/api/v1/tareas/[id]">) {
  return api("leer", async () => {
    const id = await idDe(ctx.params);
    const esperar = Math.max(0, Math.min(25, Number(new URL(req.url).searchParams.get("esperar")) || 0));
    const hasta = Date.now() + esperar * 1000;
    let t = await tareaApi(id);
    while (t && t.estado === "corriendo" && Date.now() < hasta && !req.signal.aborted) {
      await new Promise((r) => setTimeout(r, 1000));
      t = await tareaApi(id);
    }
    if (!t) throw new ErrorServicio("Tarea no encontrada.", 404);
    return t;
  });
}
