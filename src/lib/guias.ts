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
  · sistema: diagrama técnico de cajas y flechas, como los que explican una arquitectura o cómo viaja un dato. Es la forma más vistosa: prefiérela cuando el tema es técnico (componentes, servicios, quién llama a quién, un proceso con ramas o un regreso). Aquí no se usan 'puntos': llena 'nodos' y 'flechas'.
    - nodos: de 4 a 9 cajas. Cada una con 'texto' (máx. 22 caracteres), 'col' (1 a 4), 'fila' (1 a 5) y 'color'. Usa hasta 3 columnas siempre que puedas; 4 solo si hace falta. No pongas dos cajas en la misma celda. Usa el color para agrupar: mismo color, mismo tipo de cosa (por ejemplo amarillo para lo que ve el usuario, azul para servicios, verde para datos).
    - flechas: 'de' y 'a' son el número de la caja (la primera es 1). 'texto' opcional: una sola palabra de máx. 9 caracteres, y solo donde aclare algo. Acomoda las cajas para que casi todas las flechas unan vecinas de la misma fila o de la misma columna, y que el recorrido se lea de arriba abajo o de izquierda a derecha. Evita flechas que tengan que cruzar otra caja.
Formato:
- Carrusel de 4 a 7 láminas cuando el tema se explica por pasos o partes: portada, desarrollo (varía los tipos, no repitas el mismo tres veces seguidas) y una 'frase' de cierre.
- Una sola lámina cuando el mensaje cabe en una idea: una 'portada', 'lista', 'comparacion' o 'tarjeta'.
- Poco texto por lámina: se lee en dos segundos.
- Las láminas con foto se ven mejor: en portada, puntos, numerada, tarjeta y frase pon foto de la marca o una búsqueda.`;

/** "Meter gol": cómo conectar el tema con la marca sin volver el post un anuncio. */
export const golDe = (marca: string) =>
  `Este post "mete gol": además de aportar al tema, conecta con lo que hace ${marca}. Hacia el final del texto, antes de la pregunta de cierre y de los hashtags, escribe uno o dos renglones que empiecen con "En ${marca}" y digan, con naturalidad, cómo la marca trabaja ese tema con sus clientes. Usa solo lo que la marca sí puede afirmar de sí misma: nada de clientes, cifras, premios ni promesas de resultado. Que suene a criterio de quien hace ese trabajo, no a anuncio, y que no repita el resto del texto. La última lámina puede invitar a escribirle a la marca.`;

/**
 * Lo que debe cumplir un post para publicarse tal cual. Lo lee quien redacta (para entregarlo bien
 * desde el inicio) y quien revisa (para juzgar con la misma vara). Sale de lo que la revisión
 * corregía una y otra vez.
 */
export const CRITERIOS = `Criterios de calidad:
Texto del post
- Dice lo mismo que las láminas: los mismos pasos o puntos, en el mismo número y orden. Si el carrusel tiene 4 pasos, el texto habla de esos 4.
- Voz propia: no cites al medio, blog o estudio de donde salió el tema ("según X", "X lo plantea"). Cuenta la idea como criterio de la marca.
- Si el tema es una noticia sobre una empresa, puedes nombrarla una vez para dar contexto; nunca como aliada, cliente o respaldo de la marca.
- Sin cifras ni datos de terceros, salvo que vengan en el texto de la fuente y sean el centro de la noticia. No presentes un caso hipotético como si hubiera pasado.
- Sin promesas ni garantías ("siempre", "garantiza", "listo para", "sin riesgo").
- Cierra con una pregunta o una invitación a conversar.
- Hashtags con palabras completas y legibles, cada palabra con mayúscula inicial y con sus acentos (#GobernanzaDeIA, #DatosParaIA). Nada de siglas pegadas que no se entienden.
- Español claro: evita anglicismos cuando hay palabra común ("merge", "juniors", "insights").
Láminas
- Título de portada de máx. 60 caracteres; los demás títulos, máx. 45. Tienen que caber sin encimarse.
- Puntos y filas de máx. 60 caracteres, como frases completas con verbo.
- En 'comparacion', cada fila lleva sus dos lados: "izquierda | derecha", los dos con texto y de largo parecido. Nunca una fila sin la barra.
- Fondo 'acento' solo en láminas sin foto (lista, comparacion, diagrama). Con foto usa 'oscuro' o 'claro': sobre el color de la marca la foto se apaga y el título pierde contraste.
- No repitas el mismo tipo de lámina tres veces seguidas ni digas lo mismo en dos láminas.
- La última lámina cierra con una invitación.
Fotos
- Cada lámina con foto lleva una búsqueda distinta, de una escena que tenga que ver con lo que dice ESA lámina.
- Busca personas trabajando o lugares de trabajo ("team reviewing dashboard", "warehouse worker tablet", "server room engineer"). Evita lo que trae texto legible o no dice nada: "code screen", "document", "contract", "sign", "cable", "books", objetos sueltos.`;
