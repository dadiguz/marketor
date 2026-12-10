import { api, idDe } from "@/lib/api-v1";
import { fuenteYMarca, quitarFuente } from "@/lib/servicios/topics";

/** Quita la fuente. Sus topics se conservan. */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/v1/fuentes/[id]">) {
  return api("escribir", async (a) => {
    const { f, b } = await fuenteYMarca(await idDe(ctx.params));
    await quitarFuente(a, b, f.id);
    return { ok: true };
  });
}
