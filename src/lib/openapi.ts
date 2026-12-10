/**
 * Descripción de la API (/api/v1/openapi.json). Pública: solo describe, no da acceso.
 * Cubre lo general, posts y topics; semana, calendario, anuncios, marcas y cuentas se agregan después.
 */

type Op = { summary: string; description?: string; permiso?: "leer" | "escribir" | "publicar"; body?: object; params?: object[]; status?: number; query?: object[] };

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
    ...(o.body ? { requestBody: { required: true, content: { "application/json": { schema: o.body } } } } : {}),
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
      "Editar y aprobar un post exigen `version`: si alguien lo cambió después de leerlo, 409.",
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
        asignado: { type: ["object", "null"] },
        ocupado: { type: ["object", "null"], description: "Si Claude lo está trabajando, la tarea" },
      }),
    },
  },
  paths: {
    "/yo": { get: op({ summary: "Quién soy y mis permisos" }) },
    "/equipo": { get: op({ summary: "Personas y agentes (ids para asignar)" }) },
    "/marcas": { get: op({ summary: "Marcas" }) },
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
      get: op({ summary: "Un post completo", params: [ID] }),
      patch: op({ summary: "Editar un post (exige version)", permiso: "escribir", params: [ID], body: obj({ version: VERSION, titulo: { type: "string" }, copy: { type: "string" }, tipo: TIPO, pilar_id: { type: ["integer", "null"] }, fecha: { type: ["string", "null"] }, hora: { type: ["string", "null"] }, diseno: { type: "object" } }, ["version"]) }),
      delete: op({ summary: "Eliminar un post", permiso: "escribir", params: [ID] }),
    },
    "/posts/{id}/aprobar": { post: op({ summary: "Aprobar la versión que revisaste", description: "Donde la marca publica sola lo aprobado, requiere el permiso publicar.", permiso: "escribir", params: [ID], body: obj({ version: VERSION }, ["version"]) }) },
    "/posts/{id}/borrador": { post: op({ summary: "Regresar a borrador", permiso: "escribir", params: [ID] }) },
    "/posts/{id}/publicado": { post: op({ summary: "Marcar como publicado a mano", permiso: "escribir", params: [ID] }) },
    "/posts/{id}/publicar": { post: op({ summary: "Publicar ya en la red conectada", permiso: "publicar", params: [ID] }) },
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
  },
} as const;
