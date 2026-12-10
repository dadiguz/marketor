import { api } from "@/lib/api-v1";
import { all } from "@/lib/db";

/** Personas y agentes de la app. Solo a personas se les puede asignar trabajo. */
export async function GET() {
  return api("leer", async () => ({
    usuarios: await all<{ id: number; nombre: string; email: string; tipo: string; foto: string }>(
      "SELECT id, nombre, email, tipo, foto FROM usuarios ORDER BY (tipo <> 'persona'), nombre",
    ),
  }));
}
