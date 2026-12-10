import { api, idDe } from "@/lib/api-v1";
import { probarCuentaDe } from "@/lib/servicios/cuentas";

/** Comprueba que la cuenta sigue respondiendo en Meta. { ok, error }. */
export async function POST(_req: Request, ctx: RouteContext<"/api/v1/cuentas/[id]/probar">) {
  return api("escribir", async (a) => {
    const error = await probarCuentaDe(a, await idDe(ctx.params));
    return { ok: !error, error };
  });
}
