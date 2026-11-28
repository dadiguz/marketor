/** Al arrancar el servidor: cerrar lo que quedó a medias y encender el agendador de publicaciones. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { cerrarGeneracionesHuerfanas } = await import("./lib/generar");
    cerrarGeneracionesHuerfanas();
    const { cerrarTareasHuerfanas } = await import("./lib/tareas");
    cerrarTareasHuerfanas();
    const { iniciarAgenda } = await import("./lib/agenda");
    iniciarAgenda();
  }
}
