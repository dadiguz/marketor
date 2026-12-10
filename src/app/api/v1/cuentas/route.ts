import { api } from "@/lib/api-v1";
import { listarCuentasApi } from "@/lib/servicios/cuentas";

/** Cuentas de redes conectadas (sin tokens) y las marcas que las usan. Conectarlas o quitarlas se hace en pantalla. */
export async function GET() {
  return api("leer", async () => ({ cuentas: await listarCuentasApi() }));
}
