/** Rechaza envíos que vienen de otra página web (la app solo se usa desde su propia dirección local). */
export function mismoOrigen(req: Request): boolean {
  const origen = req.headers.get("origin");
  if (!origen) return true;
  try {
    return new URL(origen).host === (req.headers.get("host") ?? new URL(req.url).host);
  } catch {
    return false;
  }
}
export const ajeno = () => Response.json({ error: "Petición no permitida." }, { status: 403 });
