import type { Red } from "./marca";

/** Guías que comparten quien redacta el post y quien lo revisa. */
export const GUIA: Record<Red, string> = {
  linkedin: "LinkedIn: gancho en la primera línea, párrafos cortos con saltos de línea, entre 600 y 1,300 caracteres, cierre con una pregunta o una idea, de 3 a 5 hashtags al final.",
  instagram: "Instagram: la imagen lleva el mensaje; el texto es breve (300 a 700 caracteres), cercano, con 5 a 8 hashtags al final.",
  facebook: "Facebook: texto conversacional de 200 a 600 caracteres, uno o dos hashtags como máximo.",
  x: "X: máximo 270 caracteres, directo, sin hashtags o con uno solo.",
};

export const GUIA_LAMINAS = `Cómo armar la imagen. Tú eliges el tipo de cada lámina y escribes su texto; el diseño lo pone la plantilla.
Tipos de lámina:
- portada: titular grande sobre foto. Abre casi todos los posts.
- puntos: título y de 2 a 4 puntos cortos, con foto a media lámina.
- numerada: un paso de una secuencia (el número lo pone la plantilla, no lo escribas), con título corto EN MAYÚSCULAS, una explicación y foto.
- tarjeta: tarjeta blanca con foto, título y de 2 a 4 puntos. Para presentar un servicio o un concepto.
- lista: lista de verificación de 3 a 5 filas cortas. Sin foto.
- comparacion: dos columnas enfrentadas (antes/después, A contra B) con 3 o 4 filas. Sin foto.
- frase: frase de cierre y un llamado corto. Cierra los carruseles.
- diagrama: título corto y un esquema que dibuja la plantilla con precisión. Tú eliges la 'forma' y escribes los elementos en 'puntos', de 3 a 5, cada uno "Nombre | detalle". Úsalo cuando una idea se entiende mejor dibujada que escrita; como mucho uno o dos por carrusel. Sin foto. Formas:
  · ciclo: algo que se repite o se retroalimenta. Cada punto es solo el nombre (1 a 3 palabras, máx. 18 caracteres, sin detalle). 'texto' va al centro del ciclo: lo que el ciclo logra, en 2 a 4 palabras.
  · flujo: pasos en orden, uno debajo del otro, unidos por una línea. Nombre de máx. 30 caracteres y detalle de máx. 70.
  · capas: niveles apilados, de la punta (primero) a la base (último), cuando una cosa se apoya en la otra. Nombre de máx. 26 caracteres y detalle de máx. 45.
Formato:
- Carrusel de 4 a 7 láminas cuando el tema se explica por pasos o partes: portada, desarrollo (varía los tipos, no repitas el mismo tres veces seguidas) y una 'frase' de cierre.
- Una sola lámina cuando el mensaje cabe en una idea: una 'portada', 'lista', 'comparacion' o 'tarjeta'.
- Poco texto por lámina: se lee en dos segundos.
- Las láminas con foto se ven mejor: en portada, puntos, numerada, tarjeta y frase pon foto de la marca o una búsqueda.`;
