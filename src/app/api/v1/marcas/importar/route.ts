import { api, formulario } from "@/lib/api-v1";
import { ErrorServicio } from "@/lib/servicios/comun";
import { importarMarcaDe } from "@/lib/servicios/marcas";

/**
 * Importa el paquete de una marca (multipart/form-data, campo `archivo`: el .zip de exportar o un marca.md).
 * Si la marca ya existe, actualiza su documento y archivos y conserva sus posts.
 */
export async function POST(req: Request) {
  return api(
    "escribir",
    async (a) => {
      const f = (await formulario(req)).get("archivo");
      if (!(f instanceof File) || f.size === 0) throw new ErrorServicio("archivo: manda el .zip o el .md de la marca.");
      if (f.size > 200_000_000) throw new ErrorServicio("archivo: demasiado grande.");
      return importarMarcaDe(a, Buffer.from(await f.arrayBuffer()));
    },
    201,
  );
}
