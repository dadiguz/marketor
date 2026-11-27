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
- diagrama: título corto y un dibujo que TÚ haces en SVG (campo 'svg'). Úsalo cuando una idea se entiende mejor dibujada que escrita: un flujo, un ciclo, capas, un antes y después, quién se conecta con quién. Como mucho uno o dos por carrusel, y solo si aporta; nunca gráficas con cifras inventadas. Sin foto.
Cómo dibujar el SVG de un 'diagrama':
- Empieza con <svg viewBox="0 0 920 700" xmlns="http://www.w3.org/2000/svg"> y deja 20 px de margen por lado. Si el dibujo es más bajo, usa menos alto en el viewBox.
- Solo figuras y texto: rect, circle, ellipse, line, path, polygon, polyline, text, tspan, g, defs, marker. Nada de style, image, enlaces ni scripts.
- Colores SOLO con estas variables, que se adaptan al fondo de la lámina: var(--tinta) para texto y líneas, var(--acento2) y var(--acento) para lo que resalta, var(--suave) para rellenos discretos de cajas, var(--fondo) para texto encima de una figura rellena de var(--acento2). No escribas colores fijos.
- Texto de al menos 28 px (font-size="28" o más), font-weight 600 en etiquetas principales, con text-anchor="middle" y centrado en su figura. No definas font-family. Etiquetas de 1 a 3 palabras; si son más, pártelas en dos tspan.
- Calcula que cada texto quepa en su caja: cada letra mide cerca de 0.56 veces el tamaño de letra. Que nada se encime ni se salga.
- Líneas de 3 a 4 px, esquinas redondeadas (rx 18 a 24), flechas con marker o con un path. Entre 3 y 6 elementos: simple, limpio, alineado a una retícula.
Formato:
- Carrusel de 4 a 7 láminas cuando el tema se explica por pasos o partes: portada, desarrollo (varía los tipos, no repitas el mismo tres veces seguidas) y una 'frase' de cierre.
- Una sola lámina cuando el mensaje cabe en una idea: una 'portada', 'lista', 'comparacion' o 'tarjeta'.
- Poco texto por lámina: se lee en dos segundos.
- Las láminas con foto se ven mejor: en portada, puntos, numerada, tarjeta y frase pon foto de la marca o una búsqueda.`;
