import type { Hechos, PostTutorial } from "@/lib/tutorial";

/** Lo que cada paso necesita saber para decidir a dónde ir, qué resaltar y si ya se hizo. */
export type Ctx = {
  h: Hechos | null;
  brands: { slug: string; nombre: string }[];
  /** Dirección de la app (https://…), para lo que se le pega al agente. */
  origen: string;
};

export type Llamada = { m: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; ruta: string; nota?: string };
export type Agente = { frase: string; api: Llamada[]; nota?: string };

export type Paso = {
  id: string;
  /** Pantalla donde ocurre, para "Este paso está en …". */
  pantalla: string;
  titulo: (c: Ctx) => string;
  ruta?: (c: Ctx) => string | null;
  /** Selectores CSS, en orden de preferencia: se resalta el primero que se vea. */
  objetivo?: (c: Ctx) => string[];
  texto: (c: Ctx) => string[];
  /** Si el paso pide hacer algo: cuándo ya está hecho. Sin esto, el paso solo explica. */
  hecho?: (c: Ctx) => boolean;
  /** Qué se espera, mientras no está hecho. */
  espera?: string;
  /** No se puede seguir sin hacerlo (elegir la marca). */
  obligatorio?: boolean;
  opcional?: boolean;
  /** No hace falta mostrarlo (por ejemplo, Claude ya está conectado). */
  saltar?: (c: Ctx) => boolean;
  agente: (c: Ctx) => Agente;
};

const t = (...nombres: string[]) => nombres.map((n) => `[data-tutorial="${n}"]`);
const m = (c: Ctx) => c.h?.marca ?? null;
const slug = (c: Ctx) => m(c)?.slug ?? "{slug}";
const nombre = (c: Ctx) => m(c)?.nombre ?? "tu marca";
const post = (c: Ctx): PostTutorial | null => m(c)?.post ?? null;
const pid = (c: Ctx) => post(c)?.id ?? "{id}";
const enMarca = (c: Ctx, resto = "") => (m(c) ? `/marcas/${m(c)!.slug}${resto}` : null);
const rutaPost = (c: Ctx) => (post(c) ? enMarca(c, `/posts/${post(c)!.id}`) : enMarca(c, "/posts"));
const listo = (p: PostTutorial | null) => !!p && p.estado !== "generando" && p.estado !== "fallido";

export const PASOS: Paso[] = [
  {
    id: "bienvenida",
    pantalla: "Inicio",
    titulo: () => "Tu primer post, paso a paso",
    texto: () => [
      "Te llevo pantalla por pantalla. Al final tendrás un post de verdad: configurado, revisado y agendado en el calendario.",
      "En cada paso te digo qué se hace ahí y qué le puedes pedir a tu agente, si usas uno. Puedes salir con Escape y retomarlo desde «Tutorial» en el menú.",
    ],
    agente: () => ({ frase: "¿Qué marcas tengo en Marketor y qué hay pendiente hoy?", api: [{ m: "GET", ruta: "/marcas" }, { m: "GET", ruta: "/marcas/{slug}/pendientes" }] }),
  },
  {
    id: "claude",
    pantalla: "Ajustes",
    titulo: (c) => (c.h?.claude === "falta" ? "Conecta Claude" : "Revisa la llave de Claude"),
    ruta: () => "/ajustes",
    objetivo: () => t("api-key"),
    saltar: (c) => c.h?.claude === "ok",
    hecho: (c) => c.h?.claude === "ok",
    espera: "Esperando una llave que funcione",
    texto: (c) => [
      c.h?.claude === "falta"
        ? "Claude redacta los posts, arma las láminas y los revisa. Para eso necesita tu API key de Anthropic: pégala aquí y guarda."
        : c.h?.claude === "sin-conexion"
          ? "No se pudo hablar con Claude para comprobar la llave. Revisa la conexión; si sigue igual, vuelve a pegar la llave."
          : "Hay una llave guardada, pero Claude la rechaza. Pega una nueva y guarda; sin ella, generar posts va a fallar.",
      "Puedes seguir sin esto para conocer las pantallas, pero los pasos que usan Claude no van a terminar.",
    ],
    agente: () => ({
      frase: "¿Cuál fue el último trabajo que falló y por qué?",
      nota: "La llave de Claude solo se pone en esta pantalla: el agente no puede verla ni cambiarla.",
      api: [{ m: "GET", ruta: "/tareas?estado=fallida" }],
    }),
  },
  {
    id: "marca",
    pantalla: "Marcas",
    titulo: () => "Elige la marca",
    // Con marcas, se elige en la nota misma; sin marcas, se crea en Inicio.
    ruta: (c) => (c.brands.length ? null : "/"),
    objetivo: (c) => (c.brands.length ? t("selector-marca", "abrir-menu", "nueva-marca") : t("nueva-marca")),
    obligatorio: true,
    hecho: (c) => !!m(c),
    espera: "Elige una marca en esta nota o crea una",
    texto: (c) =>
      c.brands.length
        ? ["Todo en Marketor es de una marca: su voz, sus redes, sus topics y sus posts. Elige con cuál vas a hacer tu primer post, o crea una nueva abajo en «Nueva marca»."]
        : ["Todo en Marketor es de una marca: su voz, sus redes, sus topics y sus posts. Escribe el nombre de tu marca y pulsa «Crear marca»."],
    agente: () => ({ frase: "Crea una marca llamada «Mi Café» y dime su slug", api: [{ m: "POST", ruta: "/marcas" }, { m: "GET", ruta: "/marcas" }] }),
  },
  {
    id: "identidad",
    pantalla: "Marca y redes",
    titulo: () => "Quién es la marca",
    ruta: (c) => enMarca(c, "/marca"),
    objetivo: () => t("marca-identidad"),
    texto: (c) => [
      `Aquí va la identidad de ${nombre(c)}: qué hace, cómo habla, sus colores y tipografías, y lo que sí y no se dice. Con esto Claude redacta y diseña.`,
      "Más abajo subes el logo y fotos propias. Ponles nombres claros: Claude elige las fotos por el nombre del archivo.",
    ],
    agente: (c) => ({
      frase: `Ajusta la voz de ${nombre(c)}: cercana, sin tecnicismos, frases cortas`,
      api: [
        { m: "PATCH", ruta: `/marcas/${slug(c)}`, nota: "voz, colores, pilares…" },
        { m: "POST", ruta: `/marcas/${slug(c)}/archivos`, nota: "carpeta logos o fotos" },
      ],
    }),
  },
  {
    id: "redes",
    pantalla: "Marca y redes",
    titulo: () => "Redes, días y responsable",
    ruta: (c) => enMarca(c, "/marca"),
    objetivo: () => t("marca-redes"),
    hecho: (c) => (m(c)?.redes ?? 0) > 0,
    espera: "Activa al menos una red y guarda",
    opcional: true,
    texto: (c) => [
      "Activa las redes donde publicas y elige sus días y hora. Los posts nuevos se agendan solos en el siguiente día libre de su red.",
      `Arriba, en «Responsable de la marca», eliges quién lleva ${nombre(c)}: lo que nadie tiene asignado, y lo que crea un agente, queda con esa persona.`,
    ],
    agente: (c) => ({
      frase: `Publica en LinkedIn los martes y jueves a las 10:00 para ${nombre(c)}`,
      api: [
        { m: "PUT", ruta: `/marcas/${slug(c)}/redes` },
        { m: "PUT", ruta: `/marcas/${slug(c)}/responsable`, nota: "ids en GET /equipo" },
      ],
    }),
  },
  {
    id: "referencias",
    pantalla: "Referencias",
    titulo: () => "Posts que te gustan",
    ruta: (c) => enMarca(c, "/referencias"),
    objetivo: () => t("subir-referencias"),
    opcional: true,
    hecho: (c) => (m(c)?.refsNuevas ?? 0) > 0,
    espera: "Opcional: sube una o más capturas",
    texto: () => [
      "Sube capturas de posts que te gusten, tuyos o de otros. Claude las lee y las usa como guía de estilo: estructura, tono, cómo se ven. Nunca se republican.",
    ],
    agente: (c) => ({
      frase: `Sube estas capturas como referencias de ${nombre(c)} y léelas`,
      api: [
        { m: "POST", ruta: `/marcas/${slug(c)}/archivos`, nota: "carpeta referencias" },
        { m: "POST", ruta: `/marcas/${slug(c)}/referencias/leer` },
      ],
    }),
  },
  {
    id: "topic",
    pantalla: "Topics",
    titulo: () => "El tema de tu post",
    ruta: (c) => enMarca(c, "/topics"),
    objetivo: () => t("topic-nuevo"),
    hecho: (c) => !!m(c)?.topic,
    espera: "Esperando tu primer topic",
    texto: () => [
      "Un topic es el tema de un post. Escribe de qué quieres hablar y pulsa «Agregar topic».",
      "¿Sin ideas? Justo abajo, «Proponer topics» le pide a Claude que busque en la web de qué se está hablando y te deje varios con sus enlaces.",
    ],
    agente: (c) => ({
      frase: `Propón 3 topics para ${nombre(c)} sobre las novedades de su sector`,
      api: [
        { m: "POST", ruta: `/marcas/${slug(c)}/topics/proponer`, nota: "responde 202 con una tarea" },
        { m: "POST", ruta: `/marcas/${slug(c)}/topics`, nota: "para agregar uno a mano" },
        { m: "GET", ruta: "/tareas/{id}?esperar=25" },
      ],
    }),
  },
  {
    id: "generar",
    pantalla: "Topics",
    titulo: () => "Genera el post",
    ruta: (c) => enMarca(c, "/topics"),
    objetivo: (c) => [...(m(c)?.topic ? [`[data-tutorial="topic"][data-topic="${m(c)!.topic!.id}"]`] : []), ...t("topic")],
    hecho: (c) => !!post(c),
    espera: "Esperando que pulses «Generar posts»",
    texto: (c) => [
      m(c)?.topic ? `Este es tu topic: «${m(c)!.topic!.titulo}». Marca las redes y pulsa «Generar posts».` : "Marca las redes de tu topic y pulsa «Generar posts».",
      `Claude escribe el texto y arma las láminas. «Meter gol» hace que el texto cierre mencionando a ${nombre(c)}.`,
      ...(m(c)?.redes === 0 ? ["Antes activa al menos una red en «Marca y redes»: sin redes no hay a dónde generar."] : []),
    ],
    agente: (c) => ({
      frase: m(c)?.topic ? `Genera el post de LinkedIn del topic «${m(c)!.topic!.titulo}»` : "Genera un post de LinkedIn con mi último topic",
      api: [{ m: "POST", ruta: `/topics/${m(c)?.topic?.id ?? "{id}"}/generar`, nota: "redes y gol; responde los ids y la tarea" }],
    }),
  },
  {
    id: "trabajos",
    pantalla: "Topics",
    titulo: () => "Claude trabaja en segundo plano",
    objetivo: () => t("trabajos"),
    hecho: (c) => listo(post(c)),
    espera: "Claude está escribiendo tu post",
    texto: () => [
      "Este aviso flotante muestra lo que Claude está haciendo y te avisa cuando termina. Puedes ir a otra pantalla mientras tanto; el aviso te sigue.",
      "Si abres el post mientras Claude trabaja, verás en qué va con una barra de avance; el post se puede editar cuando termine.",
      "Suele tardar uno o dos minutos. Cuando termine, seguimos solos.",
    ],
    agente: (c) => ({ frase: "Avísame cuando el post esté listo", api: [{ m: "GET", ruta: "/tareas/{id}?esperar=25", nota: "repite hasta que no esté corriendo" }, { m: "GET", ruta: `/posts/${pid(c)}` }] }),
  },
  {
    id: "visor",
    pantalla: "El post",
    titulo: () => "Tu post",
    ruta: rutaPost,
    objetivo: () => t("visor", "vista-previa"),
    texto: (c) => [
      post(c) && post(c)!.imagenes === 0
        ? "Aquí verás las láminas cuando Claude termine de dibujarlas; pasas de una a otra con «Siguiente» o con las miniaturas."
        : "Aquí ves las láminas: pasa de una a otra con «Siguiente» o con las miniaturas.",
      "A la derecha están el texto, la fecha y el diseño de cada lámina. Si cambias algo y guardas, la imagen se vuelve a dibujar.",
    ],
    agente: (c) => ({ frase: "Muéstrame el texto y las láminas de mi último post", api: [{ m: "GET", ruta: `/posts/${pid(c)}`, nota: "trae las URLs de cada lámina" }] }),
  },
  {
    id: "revision",
    pantalla: "El post",
    titulo: () => "Revisión de calidad",
    ruta: rutaPost,
    // Mientras Claude revisa, se resalta el modal con el avance (la sección queda detrás).
    objetivo: () => t("construyendo", "revision-calidad", "vista-previa"),
    opcional: true,
    hecho: (c) => !!post(c)?.revisado,
    espera: "Opcional: pulsa «Revisar calidad»",
    texto: () => [
      "Claude mira las imágenes finales, califica el post del 1 al 10 y propone cambios de diseño, texto y fotos.",
      "Cada propuesta muestra el antes y el después: «Aplicar» la pone y la imagen se rehace; «Descartar» la quita.",
    ],
    agente: (c) => ({
      frase: "Revisa la calidad de mi post y aplica las propuestas necesarias",
      api: [
        { m: "POST", ruta: `/posts/${pid(c)}/revisar` },
        { m: "POST", ruta: `/posts/${pid(c)}/propuestas/aplicar`, nota: "con la version que leíste" },
      ],
    }),
  },
  {
    id: "corregir",
    pantalla: "El post",
    titulo: () => "Corrige una lámina",
    ruta: rutaPost,
    objetivo: () => t("construyendo", "corregir-lamina", "visor", "vista-previa"),
    texto: () => [
      "Si una lámina no te convence, escribe qué le cambiarías («título más corto», «otra foto») y pulsa «Corregir lámina». Solo se rehace esa; las demás no cambian.",
      "Aparece debajo de la lámina cuando el post tiene imágenes y está en borrador.",
    ],
    agente: (c) => ({ frase: "En la lámina 2 de mi post, pon un título más corto", api: [{ m: "POST", ruta: `/posts/${pid(c)}/laminas/2/corregir`, nota: "comentario" }] }),
  },
  {
    id: "gol",
    pantalla: "El post",
    titulo: () => "Meter gol",
    ruta: rutaPost,
    objetivo: () => t("construyendo", "meter-gol", "post-herramientas"),
    opcional: true,
    texto: (c) => [
      `«Meter gol» reescribe el cierre del texto para conectar el tema con lo que hace ${nombre(c)}. Solo cambia el texto del post, no las láminas.`,
      "Úsalo cuando quieras que el post venda un poco; sin gol, el post solo informa. El botón está abajo, junto a «Copiar texto», cuando el post ya tiene texto.",
    ],
    agente: (c) => ({ frase: `Haz que mi post cierre mencionando a ${nombre(c)}`, api: [{ m: "POST", ruta: `/posts/${pid(c)}/gol`, nota: "{ gol: true }" }] }),
  },
  {
    id: "aprobar",
    pantalla: "El post",
    titulo: () => "Agenda y aprueba",
    ruta: rutaPost,
    objetivo: () => t("post-acciones", "post-fecha"),
    hecho: (c) => !!post(c) && ["aprobado", "publicado"].includes(post(c)!.estado) && !!post(c)!.fecha,
    espera: "Esperando que lo apruebes con fecha",
    texto: (c) => [
      `Revisa la fecha y la hora en «Texto y fecha»${post(c)?.fecha ? "" : " (todavía no tiene fecha)"}; si las cambias, pulsa «Guardar».`,
      "Luego pulsa «Aprobar»: el post queda listo para su día. Si la red está conectada y la marca publica sola, sale a su hora; si no, el día que toca lo ves en Pendientes.",
      ...(post(c)?.estado === "fallido" ? ["Este post no se pudo generar, así que todavía no se puede aprobar: vuelve a generarlo con el botón de abajo cuando Claude funcione."] : []),
    ],
    agente: (c) => ({
      frase: "Agenda mi post para el próximo martes a las 10:00 y apruébalo",
      api: [
        { m: "PATCH", ruta: `/posts/${pid(c)}`, nota: "fecha, hora y version" },
        { m: "POST", ruta: `/posts/${pid(c)}/aprobar`, nota: "con la version que revisaste" },
      ],
    }),
  },
  {
    id: "calendario",
    pantalla: "Calendario",
    titulo: () => "Tu post en el calendario",
    ruta: (c) => enMarca(c, `/calendario${post(c)?.fecha ? `?mes=${post(c)!.fecha!.slice(0, 7)}` : ""}`),
    objetivo: (c) => [...(post(c)?.fecha ? [`[data-post="${post(c)!.id}"]`] : []), ...t("calendario-mes")],
    texto: (c) => [
      post(c)?.fecha ? "Ahí está tu post, en su día. Ábrelo desde aquí cuando quieras; para moverlo, cambia su fecha." : "Aquí se ve cada post en su día. Para moverlo, ábrelo y cambia su fecha.",
      "Los recuadros punteados son días que tocan según tus redes y todavía no tienen post.",
    ],
    agente: (c) => ({ frase: `¿Qué días de este mes no tienen post en ${nombre(c)}?`, api: [{ m: "GET", ruta: `/marcas/${slug(c)}/calendario?mes=AAAA-MM` }] }),
  },
  {
    id: "semana",
    pantalla: "Calendario",
    titulo: () => "Proponer una semana",
    ruta: (c) => enMarca(c, "/calendario"),
    objetivo: () => t("proponer-semana"),
    opcional: true,
    texto: (c) => [
      "Cuando ya le agarres la mano: «Proponer semana» arma un post por cada día vacío de la semana que elijas, con tus topics o con temas nuevos.",
      m(c)?.propuesta ? "Ya hay una propuesta abierta: mientras no la aceptes o la descartes, no se puede pedir otra." : "Nada entra al calendario hasta que lo aceptes.",
    ],
    agente: (c) => ({
      frase: `Propón la semana que viene para ${nombre(c)}`,
      api: [
        { m: "GET", ruta: `/marcas/${slug(c)}/semanas`, nota: "semanas y días vacíos" },
        { m: "POST", ruta: `/marcas/${slug(c)}/semana`, nota: "{ semana: lunes AAAA-MM-DD }" },
      ],
    }),
  },
  {
    id: "propuesta",
    pantalla: "Calendario",
    titulo: () => "La propuesta de semana",
    ruta: (c) => enMarca(c, m(c)?.propuesta ? "/calendario/propuesta" : "/calendario"),
    objetivo: (c) => (m(c)?.propuesta ? t("propuesta-acciones", "pestanas-calendario") : t("pestanas-calendario")),
    texto: () => [
      "En la pestaña «Propuesta de semana» revisas lo que armó Claude: abre cada post, corrige lo que haga falta y pulsa «Aceptar y calendarizar».",
      "«Descartar propuesta» la borra y sus temas vuelven a quedar libres.",
    ],
    agente: (c) => ({
      frase: "Revisa la propuesta de semana y acéptala si todo está bien",
      api: [
        { m: "GET", ruta: `/marcas/${slug(c)}/semana` },
        { m: "POST", ruta: `/marcas/${slug(c)}/semana/aceptar`, nota: "con el id de la propuesta" },
      ],
    }),
  },
  {
    id: "anuncios",
    pantalla: "Anuncios",
    titulo: () => "Anuncios (opcional)",
    ruta: (c) => enMarca(c, "/ads"),
    objetivo: () => t("nuevo-anuncio"),
    opcional: true,
    hecho: (c) => !!m(c)?.adNuevo,
    espera: "Opcional: crea un anuncio",
    texto: () => [
      "Para campañas de pago: describe qué quieres dar a conocer y Claude arma variantes con imágenes en los tamaños de Meta, LinkedIn y Google, con sus textos.",
      "La campaña se arma en cada plataforma con el paquete que descargas aquí.",
    ],
    agente: (c) => ({ frase: `Haz un anuncio de ${nombre(c)} para Meta y LinkedIn que lleve tráfico a su sitio`, api: [{ m: "POST", ruta: `/marcas/${slug(c)}/anuncios`, nota: "brief, objetivo y plataformas" }] }),
  },
  {
    id: "responsables",
    pantalla: "Posts",
    titulo: () => "Quién lleva cada cosa",
    ruta: (c) => enMarca(c, "/posts"),
    objetivo: () => t("filtro-personas", "filtro-estado"),
    texto: () => [
      "Cada post, anuncio y semana puede tener un responsable. Lo que creas queda a tu nombre; lo que crea un agente, a nombre de quien lleva la marca. «Sin asignar» quiere decir que nadie lo lleva.",
      "Con «Míos» ves solo lo tuyo, y se queda puesto al cambiar de sección. En cada post puedes cambiar el responsable o quedártelo.",
    ],
    agente: (c) => ({
      frase: `¿Qué posts de ${nombre(c)} tengo yo por revisar?`,
      api: [
        { m: "GET", ruta: "/equipo", nota: "ids de las personas" },
        { m: "GET", ruta: `/marcas/${slug(c)}/posts?estado=borrador&asignado={id}` },
        { m: "PUT", ruta: "/posts/{id}/responsable" },
      ],
    }),
  },
  {
    id: "agentes",
    pantalla: "Ajustes",
    titulo: () => "Conecta tu agente",
    ruta: () => "/ajustes#agentes",
    objetivo: () => t("agentes"),
    opcional: true,
    hecho: (c) => !!c.h?.llaveNueva,
    espera: "Opcional: crea una llave",
    texto: () => [
      "Cada agente entra con su propia llave. Ponle nombre, elige qué puede hacer y pulsa «Crear llave». La llave se ve una sola vez: cópiala.",
      "Sin «Puede publicar en redes», nada de lo que haga el agente sale publicado sin que una persona lo apruebe.",
    ],
    agente: (c) => ({
      frase: `Usa la API de Marketor en ${c.origen}/api/v1 con mi llave (Authorization: Bearer mkt_…). La guía está en ${c.origen}/api/v1/openapi.json. Empieza por GET /yo.`,
      nota: "Esto es lo que le pegas al agente, con tu llave.",
      api: [{ m: "GET", ruta: "/yo" }, { m: "GET", ruta: "/openapi.json", nota: "la guía completa" }],
    }),
  },
  {
    id: "fin",
    pantalla: "Inicio",
    titulo: () => "¡Listo!",
    texto: (c) => [
      post(c) && listo(post(c))
        ? `Ya tienes tu primer post${post(c)!.fecha ? " agendado" : ""}. Desde ahora, «Pendientes» te dice cada día qué toca publicar y qué revisar.`
        : "Ya conoces todo el camino. Cuando Claude termine tu post, «Pendientes» te dirá qué revisar y qué toca publicar cada día.",
      "Puedes volver a este tutorial cuando quieras desde «Tutorial» en el menú.",
    ],
    agente: (c) => ({ frase: `¿Qué tengo pendiente hoy en ${nombre(c)}?`, api: [{ m: "GET", ruta: `/marcas/${slug(c)}/pendientes` }] }),
  },
];

export const indiceDe = (id: string) => Math.max(0, PASOS.findIndex((p) => p.id === id));
