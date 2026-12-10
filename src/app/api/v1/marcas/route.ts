import { api, asignadoDe, cuerpo } from "@/lib/api-v1";
import { validar } from "@/lib/servicios/comun";
import { crearMarca, listarMarcas, marcaApi } from "@/lib/servicios/marcas";
import { MarcaNueva } from "@/lib/servicios/esquemas";

/** Marcas, con quién la creó y quién la lleva. ?responsable=<id>|yo para solo las de esa persona. */
export async function GET(req: Request) {
  return api("leer", async (a) => ({ marcas: await listarMarcas(asignadoDe(new URL(req.url).searchParams, a, "responsable")) }));
}

/**
 * Marca nueva (documento vacío, con las redes por defecto). La lleva quien la crea si es persona, o `responsable_id`.
 * `cuenta_id` le asigna una cuenta de redes y pide el permiso de publicar.
 */
export async function POST(req: Request) {
  return api(
    "escribir",
    async (a) => {
      const d = validar(MarcaNueva, await cuerpo(req));
      return marcaApi(await crearMarca(a, { nombre: d.nombre, cuenta: d.cuenta_id, responsable: d.responsable_id }));
    },
    201,
  );
}
