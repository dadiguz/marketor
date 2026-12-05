/**
 * Al arrancar el servidor: cerrar lo que quedó a medias y encender el agendador de publicaciones.
 * En Dokploy la base puede tardar en estar lista: se reintenta unos segundos sin tumbar el servidor.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.DATABASE_URL) return;
  const { get } = await import("./lib/db");
  for (let i = 0; i < 15; i++) {
    try {
      await get("SELECT 1");
      break;
    } catch (e) {
      if (i === 14) {
        console.error("Marketor: no hay conexión con la base de datos.", e instanceof Error ? e.message : e);
        return;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  try {
    const { cerrarGeneracionesHuerfanas } = await import("./lib/generar");
    await cerrarGeneracionesHuerfanas();
    const { cerrarTareasHuerfanas } = await import("./lib/tareas");
    await cerrarTareasHuerfanas();
    const { iniciarAgenda } = await import("./lib/agenda");
    await iniciarAgenda();
  } catch (e) {
    console.error("Marketor: no se pudo preparar el arranque.", e instanceof Error ? e.message : e);
  }
}
