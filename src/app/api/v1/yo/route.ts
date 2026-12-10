import { api } from "@/lib/api-v1";

/** Quién soy: el agente de la llave (o la persona con sesión) y sus permisos. */
export async function GET() {
  return api("leer", async (a) => ({ id: a.id, nombre: a.nombre, email: a.email, tipo: a.tipo, agente: a.agente, permisos: a.permisos }));
}
