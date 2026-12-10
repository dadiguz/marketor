import { api, cuerpo } from "@/lib/api-v1";
import { marcaOError, validar } from "@/lib/servicios/comun";
import { asignarCuentaDe } from "@/lib/servicios/cuentas";
import { marcaApi } from "@/lib/servicios/marcas";
import { Cuenta } from "@/lib/servicios/esquemas";

/** La cuenta de redes que usa la marca (ver GET /cuentas), o null. Pide el permiso de publicar. */
export async function PUT(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/cuenta">) {
  return api("publicar", async (a) => {
    const b = await marcaOError((await ctx.params).slug);
    await asignarCuentaDe(a, b, validar(Cuenta, await cuerpo(req)).cuenta_id);
    return marcaApi(b);
  });
}
