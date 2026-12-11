import { api, cuerpo } from "@/lib/api-v1";
import { marcaOError, validar } from "@/lib/servicios/comun";
import { asignarCuentaDe } from "@/lib/servicios/cuentas";
import { marcaApi } from "@/lib/servicios/marcas";
import { Cuenta } from "@/lib/servicios/esquemas";

/**
 * La cuenta de redes que usa la marca (ver GET /cuentas): una por proveedor. Con cuenta_id, el proveedor sale de la cuenta;
 * con null se quita la de `proveedor` (meta si no viene). Pide el permiso de publicar.
 */
export async function PUT(req: Request, ctx: RouteContext<"/api/v1/marcas/[slug]/cuenta">) {
  return api("publicar", async (a) => {
    const b = await marcaOError((await ctx.params).slug);
    const d = validar(Cuenta, await cuerpo(req));
    await asignarCuentaDe(a, b, d.cuenta_id, d.proveedor ?? "meta");
    return marcaApi(b);
  });
}
