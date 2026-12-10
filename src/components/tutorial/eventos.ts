/** Abre el tutorial desde cualquier parte (menú lateral): lo retoma o, si ya terminó, empieza de nuevo. */
export const EVENTO_TUTORIAL = "tutorial:abrir";
export const abrirTutorial = () => window.dispatchEvent(new Event(EVENTO_TUTORIAL));
