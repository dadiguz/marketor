/**
 * Descripción de la API (/api/v1/openapi.json). Pública: solo describe, no da acceso.
 * Cubre todas las rutas de src/app/api/v1: lo general, marcas, posts, topics, calendario y semana, anuncios y cuentas.
 * Guía para agentes, con ejemplos: API.md en la raíz del repositorio.
 */

type Op = { summary: string; description?: string; permiso?: "leer" | "escribir" | "publicar"; body?: object; multipart?: object; params?: object[]; status?: number; query?: object[] };

const ref = (n: string) => ({ $ref: `#/components/schemas/${n}` });
const p = (name: string, description: string, schema: object = { type: "string" }) => ({ name, in: "path", required: true, description, schema });
const q = (name: string, description: string, schema: object = { type: "string" }) => ({ name, in: "query", required: false, description, schema });
const ID = p("id", "Id numérico", { type: "integer" });
const SLUG = p("slug", "Slug de la marca (ver GET /marcas)");

function op(o: Op) {
  const status = String(o.status ?? 200);
  return {
    summary: o.summary,
    ...(o.description ? { description: o.description } : {}),
    "x-permiso": o.permiso ?? "leer",
    parameters: [...(o.params ?? []), ...(o.query ?? [])],
    ...(o.body || o.multipart
      ? { requestBody: { required: true, content: { ...(o.body ? { "application/json": { schema: o.body } } : {}), ...(o.multipart ? { "multipart/form-data": { schema: o.multipart } } : {}) } } }
      : {}),
    responses: {
      [status]: { description: status === "202" ? "Trabajo lanzado: espera la tarea con GET /tareas/{id}?esperar=25" : "OK" },
      "401": { description: "Sin llave o llave revocada", content: { "application/json": { schema: ref("Error") } } },
      "403": { description: "La llave no tiene el permiso", content: { "application/json": { schema: ref("Error") } } },
      "404": { description: "No existe", content: { "application/json": { schema: ref("Error") } } },
      "409": { description: "Claude lo está trabajando, cambió la versión o falta configurar algo", content: { "application/json": { schema: ref("Error") } } },
      "422": { description: "Datos no válidos", content: { "application/json": { schema: ref("Error") } } },
    },
  };
}

const obj = (props: Record<string, object>, required: string[] = []) => ({ type: "object", properties: props, ...(required.length ? { required } : {}) });
const RED = { type: "string", enum: ["linkedin", "instagram", "facebook", "x"] };
const TIPO = { type: "string", enum: ["empresa", "actualidad", "opinion", "efemeride"] };
const VERSION = { type: "integer", description: "La versión del post que leíste. Si cambió, 409." };
const VERSION_VARIANTE = { type: "integer", description: "La versión de la variante que leíste. Si cambió, 409." };
const RESPONSABLE = obj({ usuario_id: { type: ["integer", "null"], description: "Id de una persona (ver /equipo) o null" } }, ["usuario_id"]);
const RESPONSABLE_ACTUAL = {
  type: ["object", "null"],
  description: "Quién lo tiene: la persona asignada, o null si nadie lo lleva (no se hereda de la marca).",
  properties: { id: { type: "integer" }, nombre: { type: "string" } },
};
const ASIGNAR_A = { type: ["integer", "null"], description: "Persona que lo tendrá. Si no viene: quien lo pide si es persona; si es un agente, el responsable de la marca (si no tiene, queda sin asignar)." };
const PLATAFORMA = { type: "string", enum: ["meta", "linkedin", "google"] };
const OBJETIVO = { type: "string", enum: ["reconocimiento", "trafico", "contactos", "ventas"] };
const ORDEN = p("orden", "Número de variante, desde 1", { type: "integer" });
const AD_CAMPOS = {
  brief: { type: "string", description: "Qué se quiere dar a conocer (al menos una frase)" },
  objetivo: OBJETIVO,
  plataformas: { type: "array", items: PLATAFORMA },
  variantes: { type: "integer", minimum: 1, maximum: 4 },
  nombre: { type: "string" },
  audiencia: { type: "string" },
  oferta: { type: "string" },
  url: { type: "string", description: "Página de destino pública (https://…)" },
  idioma: { type: "string", enum: ["es", "en"] },
  asignar_a: ASIGNAR_A,
};
const COLORES = obj({ fondo: { type: "string" }, texto: { type: "string" }, acento: { type: "string" }, acento2: { type: "string" }, claro: { type: "string" } });
const RED_CFG = obj({ red: RED, activa: { type: "boolean" }, idioma: { type: "string", enum: ["es", "en"] }, dias: { type: "array", items: { type: "integer", minimum: 1, maximum: 7 } }, hora: { type: "string" }, aprobacion: { type: "boolean" } }, ["red"]);

export const openapi = {
  openapi: "3.1.0",
  info: {
    title: "Marketor API",
    version: "1",
    description: [
      "API para agentes. Autenticación: `Authorization: Bearer mkt_…` (llaves en Ajustes → Agentes).",
      "Permisos: `leer` (siempre), `escribir`, `publicar`. Sin `publicar`, nada de lo que hace la llave sale en una red sin que una persona intervenga:",
      "no puede publicar, ni aprobar o editar un aprobado donde la marca publica sola, y lo que genera queda en borrador.",
      "Los trabajos largos responden 202 con una tarea; `GET /tareas/{id}?esperar=25` espera hasta 25 s y su `resultado` trae los ids creados.",
      "Editar y aprobar un post exigen `version`: si alguien lo cambió después de leerlo, 409. En anuncios, la versión va por variante.",
      "La regla de `publicar` también cubre aceptar una semana (sin el permiso, en redes donde la marca publica sola los posts quedan en borrador),",
      "cambiar la cuenta de una marca, la publicación automática y quitar la aprobación de una red.",
      "Lo que crea un agente queda asignado al responsable de la marca (o a quien indique `asignar_a`); si la marca no tiene responsable, queda sin asignar. Solo se asigna a personas.",
      "Posts, anuncios y semanas traen `responsable`: la persona asignada, o null si nadie lo lleva (sin asignar no se hereda de la marca). No toques lo que tiene otra persona salvo que te lo pidan.",
      "Imágenes: `GET /archivo/…` (las URLs vienen en cada post), con `?w=480` para una miniatura webp.",
    ].join(" "),
  },
  servers: [{ url: "/api/v1" }],
  security: [{ llave: [] }],
  components: {
    securitySchemes: { llave: { type: "http", scheme: "bearer", description: "Llave mkt_…" } },
    schemas: {
      Error: obj({ error: { type: "string" } }, ["error"]),
      Tarea: obj({
        id: { type: "integer" },
        marca: { type: ["string", "null"] },
        titulo: { type: "string" },
        estado: { type: "string", enum: ["corriendo", "lista", "fallida"] },
        mensaje: { type: "string" },
        recurso: { type: "string" },
        resultado: { description: "JSON con los ids creados, por ejemplo { posts: [12, 13] }" },
        pedido_por: { type: ["object", "null"] },
      }),
      Post: obj({
        id: { type: "integer" },
        marca: { type: "string" },
        red: RED,
        estado: { type: "string", enum: ["generando", "borrador", "aprobado", "publicado", "fallido"] },
        version: { type: "integer" },
        titulo: { type: "string" },
        copy: { type: "string" },
        fecha: { type: ["string", "null"] },
        hora: { type: ["string", "null"] },
        imagenes: { type: "array", items: obj({ n: { type: "integer" }, url: { type: "string" }, miniatura: { type: "string" } }) },
        diseno: { type: "object", description: "Láminas de la imagen (solo en GET /posts/{id})" },
        revision: { type: ["object", "null"], description: "Calificación, observaciones y propuestas de cambio" },
        asignado: { type: ["object", "null"], description: "Persona asignada (igual que `responsable`, con su id y nombre)" },
        responsable: RESPONSABLE_ACTUAL,
        ocupado: { type: ["object", "null"], description: "Si Claude lo está trabajando, la tarea" },
        externo_id: { type: ["string", "null"], description: "Id de lo publicado en la red: post de la página (Facebook), medio (Instagram) o urn (LinkedIn)" },
        publicacion: obj({
          automatica: { type: "boolean", description: "Si al llegar su fecha y hora sale solo (cuenta asignada a la marca y publicación automática de la red encendida)" },
          motivo: { type: ["string", "null"], enum: ["sin_cuenta", "sin_ig", "auto_apagado", "vencida", "sin_soporte", null], description: "Por qué no sale solo; null si sale solo" },
          aviso: { type: ["string", "null"], description: "El mismo motivo en una frase para la persona" },
        }, ["automatica", "motivo"]),
      }),
      Resultados: obj({
        post_id: { type: "integer" },
        red: RED,
        reacciones: { type: ["integer", "null"] },
        comentarios: { type: ["integer", "null"] },
        compartidos: { type: ["integer", "null"] },
        guardados: { type: ["integer", "null"], description: "Solo Instagram" },
        alcance: { type: ["integer", "null"], description: "Personas distintas que lo vieron. Facebook pide read_insights; Instagram, instagram_manage_insights" },
        vistas: { type: ["integer", "null"] },
        clics: { type: ["integer", "null"] },
        interacciones: { type: ["integer", "null"], description: "El total de la red si lo da; si no, reacciones + comentarios + compartidos + guardados" },
        avisos: { type: "array", items: { type: "string" }, description: "Por ejemplo, que falta read_insights o que LinkedIn no da estadísticas de perfiles personales" },
        omitidas: { type: "array", items: { type: "string" }, description: "Métricas que la red no dio (deprecadas o que no aplican)" },
        metricas: { type: "object", additionalProperties: { type: "number" }, description: "Las métricas tal como llegaron" },
        error: { type: ["string", "null"], description: "Error del último intento; las cifras son las de la última lectura buena" },
        leido_en: { type: ["string", "null"], description: "Última lectura buena, hora local" },
        viejo: { type: "boolean", description: "El último intento tiene más de una hora" },
      }),
    },
  },
  paths: {
    "/openapi.json": { get: { ...op({ summary: "Esta descripción (no pide llave)" }), security: [] } },
    "/yo": { get: op({ summary: "Quién soy y mis permisos" }) },
    "/equipo": { get: op({ summary: "Personas y agentes (ids para asignar)" }) },
    "/marcas": {
      get: op({ summary: "Marcas, con quién la creó y quién la lleva", query: [q("responsable", "id o yo")] }),
      post: op({ summary: "Crear una marca", description: "`cuenta_id` pide el permiso publicar.", permiso: "escribir", status: 201, body: obj({ nombre: { type: "string" }, cuenta_id: { type: ["integer", "null"] }, responsable_id: { type: ["integer", "null"] } }, ["nombre"]) }),
    },
    "/marcas/importar": { post: op({ summary: "Importar el paquete de una marca (.zip o marca.md)", permiso: "escribir", status: 201, multipart: obj({ archivo: { type: "string", format: "binary" } }, ["archivo"]) }) },
    "/marcas/{slug}": {
      get: op({ summary: "Una marca completa: voz, colores, pilares, redes, cuenta y archivos", params: [SLUG] }),
      patch: op({
        summary: "Editar el documento de la marca (lo que no mandes se queda)",
        permiso: "escribir",
        params: [SLUG],
        body: obj({ nombre: { type: "string" }, descripcion: { type: "string" }, voz: { type: "string" }, sitio: { type: "string" }, colores: COLORES, fuente_titulos: { type: "string" }, fuente_texto: { type: "string" }, fotos_bn: { type: "boolean" }, diagramas_vivos: { type: "boolean" }, si: { type: "array", items: { type: "string" } }, no: { type: "array", items: { type: "string" } }, pilares: { type: "array", items: obj({ nombre: { type: "string" }, descripcion: { type: "string" } }, ["nombre"]) } }),
      }),
      delete: op({ summary: "Eliminar la marca con todo lo suyo (no se puede deshacer)", description: "Manda `confirmar` con el slug (en el cuerpo o como ?confirmar=).", permiso: "escribir", params: [SLUG], query: [q("confirmar", "el slug de la marca")], body: obj({ confirmar: { type: "string" } }) }),
    },
    "/marcas/{slug}/redes": { put: op({ summary: "Cadencia por red (solo cambia lo que mandes)", description: "`aprobacion: false` pide el permiso publicar.", permiso: "escribir", params: [SLUG], body: obj({ redes: { type: "array", items: RED_CFG } }, ["redes"]) }) },
    "/marcas/{slug}/responsable": { put: op({ summary: "Quién lleva la marca", permiso: "escribir", params: [SLUG], body: RESPONSABLE }) },
    "/marcas/{slug}/archivos": {
      get: op({ summary: "Logos, fotos, tipografías y referencias, con URL", params: [SLUG] }),
      post: op({ summary: "Subir archivos a una carpeta", permiso: "escribir", status: 201, params: [SLUG], multipart: obj({ carpeta: { type: "string", enum: ["logos", "fotos", "fuentes", "referencias"] }, archivos: { type: "array", items: { type: "string", format: "binary" } }, como: { type: "string", enum: ["logo", "logo-claro", "isotipo"] } }, ["carpeta", "archivos"]) }),
    },
    "/marcas/{slug}/archivos/{carpeta}/{nombre}": { delete: op({ summary: "Quitar un logo, foto o tipografía", permiso: "escribir", params: [SLUG, p("carpeta", "logos | fotos | fuentes"), p("nombre", "Nombre del archivo")] }) },
    "/marcas/{slug}/exportar": { get: op({ summary: "Paquete .zip de la marca (sin posts)", params: [SLUG] }) },
    "/marcas/{slug}/resultados": {
      get: op({
        summary: "Resumen de resultados: lo publicado en los últimos días por interacción y los totales por red",
        description: "Solo posts publicados desde Marketor en Facebook, Instagram o LinkedIn. Cada post trae `resultados` (la última lectura, o null si nunca se leyó). No lee en la red: usa GET /posts/{id}/resultados?actualizar=1 para eso.",
        params: [SLUG],
        query: [q("dias", "1 a 90 (30 por defecto)", { type: "integer" })],
      }),
    },
    "/marcas/{slug}/pendientes": { get: op({ summary: "Lo que hay que hacer hoy: toca publicar, por revisar, fallidos, generando y días sin post", params: [SLUG], query: [q("asignado", "id o yo")] }) },
    "/marcas/{slug}/referencias": { get: op({ summary: "Referencias y lo que Claude leyó de cada una", params: [SLUG] }) },
    "/marcas/{slug}/referencias/leer": { post: op({ summary: "Claude lee las referencias pendientes (en segundo plano)", permiso: "escribir", status: 202, params: [SLUG] }) },
    "/marcas/{slug}/referencias/{id}": { delete: op({ summary: "Quitar una referencia", permiso: "escribir", params: [SLUG, ID] }) },
    "/marcas/{slug}/cuenta": {
      put: op({
        summary: "La cuenta de redes que usa la marca (una por proveedor), o null",
        description: "Con `cuenta_id`, el proveedor (meta o linkedin) sale de la cuenta. Con `cuenta_id: null` se quita la de `proveedor` (meta si no viene).",
        permiso: "publicar",
        params: [SLUG],
        body: obj({ cuenta_id: { type: ["integer", "null"] }, proveedor: { type: "string", enum: ["meta", "linkedin"] } }, ["cuenta_id"]),
      }),
    },
    "/marcas/{slug}/publicacion": {
      put: op({
        summary: "Publicación automática en Facebook, Instagram y LinkedIn (solo cambia lo que mandes)",
        description: "Cada red solo se enciende si la marca tiene cuenta para ella. Responde `publicacion_automatica` con cómo quedó.",
        permiso: "publicar",
        params: [SLUG],
        body: obj({ facebook: { type: "boolean" }, instagram: { type: "boolean" }, linkedin: { type: "boolean" } }),
      }),
    },
    "/cuentas": {
      get: op({
        summary: "Cuentas de redes conectadas (sin tokens) y sus marcas",
        description: "`proveedor`: meta (página de Facebook con su Instagram) o linkedin (`tipo` persona u organizacion, con `urn`). LinkedIn trae `vence_en`, `dias_para_vencer` y `se_renueva`. Conectar o quitar cuentas se hace en pantalla.",
      }),
    },
    "/cuentas/{id}/probar": {
      post: op({
        summary: "Comprobar que la cuenta responde en su red (Meta o LinkedIn)",
        description: "Responde `{ ok, error, permisos, aviso_permisos }`. En Meta, `permisos` dice si el token tiene `read_insights` e `instagram_manage_insights` (null si no se pudo saber); `aviso_permisos` explica qué falta.",
        permiso: "escribir",
        params: [ID],
      }),
    },
    "/tareas": { get: op({ summary: "Últimos trabajos", query: [q("marca", "slug"), q("estado", "corriendo | lista | fallida"), q("mias", "1 para solo los míos"), q("limite", "máximo 200")] }) },
    "/tareas/{id}": { get: op({ summary: "Un trabajo; con ?esperar=N espera hasta N s (máximo 25) a que termine", params: [ID], query: [q("esperar", "segundos", { type: "integer" })] }) },
    "/archivo/{ruta}": { get: op({ summary: "Imagen o archivo (rutas de las URLs de cada post)", params: [p("ruta", "posts/12/1.jpg, …")], query: [q("w", "160 | 240 | 480 | 720: miniatura webp", { type: "integer" })] }) },

    "/marcas/{slug}/posts": {
      get: op({ summary: "Posts de la marca", params: [SLUG], query: [q("estado", "generando | borrador | aprobado | publicado | fallido"), q("red", "red"), q("desde", "AAAA-MM-DD"), q("hasta", "AAAA-MM-DD"), q("asignado", "id o yo"), q("limite", "máximo 500")] }),
      post: op({ summary: "Crear un post a mano", permiso: "escribir", status: 201, params: [SLUG], body: obj({ red: RED, titulo: { type: "string" }, copy: { type: "string" }, tipo: TIPO, pilar_id: { type: ["integer", "null"] }, fecha: { type: ["string", "null"] }, hora: { type: ["string", "null"] }, diseno: { type: "object" } }, ["red"]) }),
    },
    "/marcas/{slug}/posts/proponer": { post: op({ summary: "Proponer posts (usa topics sin usar o busca nuevos)", permiso: "escribir", status: 202, params: [SLUG], body: obj({ cuantos: { type: "integer" }, redes: { type: "array", items: RED }, gol: { type: "boolean" } }, ["cuantos", "redes"]) }) },
    "/marcas/{slug}/posts/eliminar": { post: op({ summary: "Eliminar varios posts", permiso: "escribir", params: [SLUG], body: obj({ ids: { type: "array", items: { type: "integer" } } }, ["ids"]) }) },
    "/posts/{id}": {
      get: op({ summary: "Un post completo", description: "Incluye `publicacion`: si saldrá solo a su fecha y hora y, si no, el motivo (sin_cuenta, sin_ig, auto_apagado, vencida, sin_soporte).", params: [ID] }),
      patch: op({ summary: "Editar un post (exige version)", permiso: "escribir", params: [ID], body: obj({ version: VERSION, titulo: { type: "string" }, copy: { type: "string" }, tipo: TIPO, pilar_id: { type: ["integer", "null"] }, fecha: { type: ["string", "null"] }, hora: { type: ["string", "null"] }, diseno: { type: "object" } }, ["version"]) }),
      delete: op({ summary: "Eliminar un post", permiso: "escribir", params: [ID] }),
    },
    "/posts/{id}/aprobar": { post: op({ summary: "Aprobar la versión que revisaste", description: "Donde la marca publica sola lo aprobado, requiere el permiso publicar.", permiso: "escribir", params: [ID], body: obj({ version: VERSION }, ["version"]) }) },
    "/posts/{id}/borrador": { post: op({ summary: "Regresar a borrador", permiso: "escribir", params: [ID] }) },
    "/posts/{id}/publicado": { post: op({ summary: "Marcar como publicado a mano", permiso: "escribir", params: [ID] }) },
    "/posts/{id}/publicar": {
      post: op({
        summary: "Publicar ya en la red conectada (Facebook, Instagram o LinkedIn)",
        description: "En LinkedIn: si el post tiene carrusel.pdf se publica como documento; si no, con sus imágenes (una o varias); sin nada, solo texto. Responde `enlace`.",
        permiso: "publicar",
        params: [ID],
      }),
    },
    "/posts/{id}/borrar-de-red": {
      post: op({
        summary: "Borrar de la red un post publicado; en Marketor vuelve a borrador",
        description: "Facebook, Instagram o LinkedIn, con la cuenta de la marca. No se deshace: se pierden reacciones y comentarios. Responde `resultado`: `borrado` o `no_existia` (la red dijo que ya no estaba; también vuelve a borrador). Si la red no deja borrarlo (por ejemplo, Instagram), 409 con el motivo y el post no cambia.",
        permiso: "publicar",
        params: [ID],
      }),
    },
    "/posts/{id}/resultados": {
      get: op({
        summary: "Estadísticas de un post publicado",
        description: "La última lectura guardada (`resultados`, ver el esquema Resultados; null si el post no está publicado en una red que Marketor lee). Con `?actualizar=1` la lee de nuevo en la red.",
        params: [ID],
        query: [q("actualizar", "1 para leer de nuevo en la red")],
      }),
    },
    "/posts/{id}/regenerar": { post: op({ summary: "Volver a generar con Claude (el post nuevo tiene otro id)", permiso: "escribir", status: 202, params: [ID] }) },
    "/posts/{id}/revisar": { post: op({ summary: "Revisión de calidad", permiso: "escribir", status: 202, params: [ID], body: obj({ corregir: { type: "boolean" } }) }) },
    "/posts/{id}/gol": { post: op({ summary: "Meter o quitar el gol (mencionar a la marca)", permiso: "escribir", status: 202, params: [ID], body: obj({ gol: { type: "boolean" } }, ["gol"]) }) },
    "/posts/{id}/responsable": { put: op({ summary: "Asignar a una persona (o null)", permiso: "escribir", params: [ID], body: obj({ usuario_id: { type: ["integer", "null"] } }, ["usuario_id"]) }) },
    "/posts/{id}/paquete": { get: op({ summary: "Zip con imágenes, PDF y texto", params: [ID] }) },
    "/posts/{id}/laminas/{n}/corregir": { post: op({ summary: "Rehacer una lámina con un comentario", permiso: "escribir", status: 202, params: [ID, p("n", "Número de lámina, desde 1", { type: "integer" })], body: obj({ comentario: { type: "string" } }, ["comentario"]) }) },
    "/posts/{id}/propuestas/aplicar": { post: op({ summary: "Aplicar propuestas de la revisión", permiso: "escribir", params: [ID], body: obj({ propuestas: { oneOf: [{ type: "array", items: { type: "string" } }, { const: "todas" }] }, version: VERSION }, ["propuestas"]) }) },
    "/posts/{id}/propuestas/{propuesta}/descartar": { post: op({ summary: "Descartar una propuesta", permiso: "escribir", params: [ID, p("propuesta", "Id de la propuesta")] }) },

    "/marcas/{slug}/topics": {
      get: op({ summary: "Topics de la marca", params: [SLUG], query: [q("estado", "nuevo | usado | descartado"), q("limite", "máximo 500")] }),
      post: op({ summary: "Crear un topic", permiso: "escribir", status: 201, params: [SLUG], body: obj({ titulo: { type: "string" }, notas: { type: "string" }, tipo: TIPO, pilar_id: { type: ["integer", "null"] }, url: { type: "string" } }, ["titulo"]) }),
    },
    "/marcas/{slug}/topics/proponer": { post: op({ summary: "Claude propone topics (búsqueda web)", permiso: "escribir", status: 202, params: [SLUG], body: obj({ cuantos: { type: "integer" } }, ["cuantos"]) }) },
    "/topics/{id}": { get: op({ summary: "Un topic", params: [ID] }) },
    "/topics/{id}/descartar": { post: op({ summary: "Descartar", permiso: "escribir", params: [ID] }) },
    "/topics/{id}/restaurar": { post: op({ summary: "Restaurar", permiso: "escribir", params: [ID] }) },
    "/topics/{id}/generar": { post: op({ summary: "Generar un post por red desde el topic", description: "Responde los ids de los posts y la tarea. Sin permiso publicar quedan en borrador.", permiso: "escribir", status: 202, params: [ID], body: obj({ redes: { type: "array", items: RED }, gol: { type: "boolean" } }, ["redes"]) }) },
    "/marcas/{slug}/fuentes": {
      get: op({ summary: "Fuentes de topics", params: [SLUG] }),
      post: op({ summary: "Agregar una fuente (rss, dailydev o x)", permiso: "escribir", status: 201, params: [SLUG], body: obj({ tipo: { type: "string", enum: ["rss", "dailydev", "x"] }, valor: { type: "string" }, nombre: { type: "string" }, dailydev: { type: "string" } }, ["tipo"]) }),
    },
    "/marcas/{slug}/fuentes/leer": { post: op({ summary: "Leer las fuentes", description: "Con fuentes de X hay que mandar confirmar_costo: true (o solo_gratis: true).", permiso: "escribir", params: [SLUG], body: obj({ confirmar_costo: { type: "boolean" }, solo_gratis: { type: "boolean" } }) }) },
    "/fuentes/{id}": { delete: op({ summary: "Quitar una fuente (sus topics se quedan)", permiso: "escribir", params: [ID] }) },
    "/fuentes/{id}/leer": { post: op({ summary: "Leer una fuente (X pide confirmar_costo)", permiso: "escribir", params: [ID], body: obj({ confirmar_costo: { type: "boolean" } }) }) },

    "/marcas/{slug}/calendario": { get: op({ summary: "Calendario de un mes: posts, sin fecha y días sin post", params: [SLUG], query: [q("mes", "AAAA-MM (por defecto el actual)")] }) },
    "/marcas/{slug}/semanas": { get: op({ summary: "Semanas que se pueden proponer y sus días vacíos", params: [SLUG] }) },
    "/marcas/{slug}/semana": {
      get: op({ summary: "La propuesta de semana abierta, con sus posts (o null)", params: [SLUG] }),
      post: op({ summary: "Proponer una semana (un post por cada día vacío)", description: "Solo una propuesta abierta por marca (409). Nada entra al calendario hasta aceptarla.", permiso: "escribir", status: 202, params: [SLUG], body: obj({ semana: { type: "string", description: "Su lunes, AAAA-MM-DD" }, gol: { type: "boolean" }, asignar_a: ASIGNAR_A }, ["semana"]) }),
    },
    "/marcas/{slug}/semana/aceptar": { post: op({ summary: "Aceptar la propuesta: sus posts entran al calendario", description: "Sin el permiso publicar, en redes donde la marca publica sola quedan en borrador (en_borrador_por_permiso). Con llave, `propuesta` es obligatorio (422 si falta): el id de la que revisaste; si la abierta ya es otra, 409.", permiso: "escribir", params: [SLUG], body: obj({ propuesta: { type: "integer", description: "Id de la propuesta que revisaste. Obligatorio con llave." } }, ["propuesta"]) }) },
    "/marcas/{slug}/semana/descartar": { post: op({ summary: "Descartar la propuesta (borra sus posts, libera sus topics)", description: "Con llave, `propuesta` es obligatorio (422 si falta); si la abierta ya es otra, 409.", permiso: "escribir", params: [SLUG], body: obj({ propuesta: { type: "integer", description: "Id de la propuesta que revisaste. Obligatorio con llave." } }, ["propuesta"]) }) },
    "/marcas/{slug}/semana/posts/{id}": { delete: op({ summary: "Quitar un post de la propuesta", permiso: "escribir", params: [SLUG, ID] }) },
    "/marcas/{slug}/semana/responsable": { put: op({ summary: "Quién tiene la propuesta (sus posts pasan a esa persona)", permiso: "escribir", params: [SLUG], body: RESPONSABLE }) },

    "/marcas/{slug}/anuncios": {
      get: op({ summary: "Anuncios de la marca", params: [SLUG], query: [q("estado", "generando | borrador | aprobado | fallido"), q("asignado", "id o yo"), q("limite", "máximo 500")] }),
      post: op({
        summary: "Crear un anuncio y generar sus variantes",
        description: "JSON sin imágenes, o multipart/form-data con los mismos campos (plataformas repetido o separado por comas) y hasta 3 imágenes en `base`.",
        permiso: "escribir",
        status: 202,
        params: [SLUG],
        body: obj(AD_CAMPOS, ["brief", "objetivo", "plataformas"]),
        multipart: obj({ ...AD_CAMPOS, plataformas: { type: "string", description: "meta,linkedin,google" }, base: { type: "array", maxItems: 3, items: { type: "string", format: "binary" } } }, ["brief", "objetivo", "plataformas"]),
      }),
    },
    "/anuncios/{id}": {
      get: op({ summary: "Un anuncio con sus variantes (versión, textos, diseño, imágenes por formato, revisión)", params: [ID] }),
      delete: op({ summary: "Eliminar un anuncio", permiso: "escribir", params: [ID] }),
    },
    "/anuncios/{id}/variantes/{orden}": {
      patch: op({
        summary: "Editar los textos de una variante (exige version)",
        permiso: "escribir",
        params: [ID, ORDEN],
        body: obj({
          version: VERSION_VARIANTE,
          meta: obj({ texto_principal: { type: "string" }, titular: { type: "string" }, descripcion: { type: "string" }, cta: { type: "string" } }),
          linkedin: obj({ texto: { type: "string" }, titular: { type: "string" }, descripcion: { type: "string" }, cta: { type: "string" } }),
          google: obj({ titulares: { type: "array", items: { type: "string" } }, titular_largo: { type: "string" }, descripciones: { type: "array", items: { type: "string" } }, nombre_empresa: { type: "string" } }),
        }, ["version"]),
      }),
    },
    "/anuncios/{id}/variantes/{orden}/corregir": { post: op({ summary: "Rehacer una variante con un comentario", permiso: "escribir", status: 202, params: [ID, ORDEN], body: obj({ comentario: { type: "string" } }, ["comentario"]) }) },
    "/anuncios/{id}/variantes/{orden}/revisar": { post: op({ summary: "Revisión de calidad de una variante", permiso: "escribir", status: 202, params: [ID, ORDEN] }) },
    "/anuncios/{id}/aprobar": { post: op({ summary: "Aprobar las versiones que revisaste", description: "Un anuncio no sale solo en ninguna red: no pide publicar.", permiso: "escribir", params: [ID], body: obj({ versiones: { type: "object", additionalProperties: { type: "integer" }, description: "{ \"1\": 3, \"2\": 1 }: versión de cada variante" } }, ["versiones"]) }) },
    "/anuncios/{id}/borrador": { post: op({ summary: "Regresar a borrador", permiso: "escribir", params: [ID] }) },
    "/anuncios/{id}/regenerar": { post: op({ summary: "Generar variantes nuevas (reemplazan las actuales)", permiso: "escribir", status: 202, params: [ID], body: obj({ variantes: { type: "integer", minimum: 1, maximum: 4 } }) }) },
    "/anuncios/{id}/responsable": { put: op({ summary: "Asignar a una persona (o null)", permiso: "escribir", params: [ID], body: RESPONSABLE }) },
    "/anuncios/{id}/paquete": { get: op({ summary: "Zip con las imágenes y los textos por plataforma", params: [ID] }) },
  },
} as const;
