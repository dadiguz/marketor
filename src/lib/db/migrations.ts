/**
 * Migraciones de SQLite. Cada entrada se aplica una vez, en orden.
 * Nunca edites una migración ya publicada: agrega una nueva.
 */
export const migrations: { id: number; name: string; sql: string }[] = [
  {
    id: 1,
    name: "modelo_inicial",
    sql: /* sql */ `
CREATE TABLE brands (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  nombre TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '',
  voz TEXT NOT NULL DEFAULT '',
  sitio TEXT NOT NULL DEFAULT '',
  colores_json TEXT NOT NULL DEFAULT '{}',
  fuente_titulos TEXT NOT NULL DEFAULT '',
  fuente_texto TEXT NOT NULL DEFAULT '',
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Lo que la marca puede y no puede decir de sí misma.
CREATE TABLE brand_facts (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('si_afirmar','no_afirmar')),
  afirmacion TEXT NOT NULL
);
-- Pilares de contenido: opcionales, solo sirven para ver el reparto.
CREATE TABLE pillars (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT ''
);
-- Redes donde publica la marca, con su idioma y cadencia.
CREATE TABLE networks (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  red TEXT NOT NULL,
  activa INTEGER NOT NULL DEFAULT 1,
  idioma TEXT NOT NULL DEFAULT 'es',
  dias_json TEXT NOT NULL DEFAULT '[]',
  hora TEXT NOT NULL DEFAULT '10:00',
  requiere_aprobacion INTEGER NOT NULL DEFAULT 1,
  UNIQUE (brand_id, red)
);
-- Fuentes de topics (RSS por ahora).
CREATE TABLE sources (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL DEFAULT 'rss',
  nombre TEXT NOT NULL,
  url TEXT NOT NULL,
  activa INTEGER NOT NULL DEFAULT 1,
  ultima_lectura TEXT,
  ultimo_error TEXT,
  UNIQUE (brand_id, url)
);
CREATE TABLE topics (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  titulo TEXT NOT NULL,
  notas TEXT NOT NULL DEFAULT '',
  tipo TEXT NOT NULL DEFAULT 'actualidad',
  pillar_id INTEGER REFERENCES pillars(id) ON DELETE SET NULL,
  source_id INTEGER REFERENCES sources(id) ON DELETE SET NULL,
  url TEXT NOT NULL DEFAULT '',
  guid TEXT,
  estado TEXT NOT NULL DEFAULT 'nuevo' CHECK (estado IN ('nuevo','usado','descartado')),
  creado_por TEXT NOT NULL DEFAULT '',
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX topics_guid ON topics(brand_id, guid) WHERE guid IS NOT NULL;
-- Lake: screenshots de posts que sirven de referencia de estilo. Nunca se republican.
CREATE TABLE refs (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  archivo TEXT NOT NULL,
  analizado INTEGER NOT NULL DEFAULT 0,
  red TEXT NOT NULL DEFAULT '',
  tema TEXT NOT NULL DEFAULT '',
  tipo TEXT NOT NULL DEFAULT '',
  tono TEXT NOT NULL DEFAULT '',
  estructura TEXT NOT NULL DEFAULT '',
  texto TEXT NOT NULL DEFAULT '',
  error TEXT,
  creado_en TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (brand_id, archivo)
);
CREATE TABLE posts (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  topic_id INTEGER REFERENCES topics(id) ON DELETE SET NULL,
  red TEXT NOT NULL,
  idioma TEXT NOT NULL DEFAULT 'es',
  tipo TEXT NOT NULL DEFAULT 'actualidad',
  pillar_id INTEGER REFERENCES pillars(id) ON DELETE SET NULL,
  titulo TEXT NOT NULL DEFAULT '',
  copy TEXT NOT NULL DEFAULT '',
  diseno_json TEXT NOT NULL DEFAULT '{}',
  imagenes INTEGER NOT NULL DEFAULT 0,
  estado TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('generando','borrador','aprobado','publicado','fallido')),
  fecha TEXT,
  hora TEXT,
  publicado_en TEXT,
  error TEXT,
  creado_por TEXT NOT NULL DEFAULT '',
  aprobado_por TEXT,
  creado_en TEXT NOT NULL DEFAULT (datetime('now')),
  actualizado_en TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX posts_fecha ON posts(brand_id, fecha);
CREATE TABLE usage_log (
  id INTEGER PRIMARY KEY,
  paso TEXT NOT NULL,
  modelo TEXT NOT NULL,
  tokens_entrada INTEGER NOT NULL DEFAULT 0,
  tokens_salida INTEGER NOT NULL DEFAULT 0,
  costo_usd REAL NOT NULL DEFAULT 0,
  duracion_ms INTEGER NOT NULL DEFAULT 0,
  fecha TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  quien TEXT NOT NULL,
  que TEXT NOT NULL,
  detalle TEXT NOT NULL DEFAULT '',
  fecha TEXT NOT NULL DEFAULT (datetime('now'))
);
`,
  },
  {
    id: 2,
    name: "publicacion",
    sql: /* sql */ `
-- Cuenta conectada de una marca (los tokens van en el llavero, no aquí).
CREATE TABLE connections (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  proveedor TEXT NOT NULL,
  datos_json TEXT NOT NULL DEFAULT '{}',
  auto_json TEXT NOT NULL DEFAULT '{}',
  conectado_en TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (brand_id, proveedor)
);
ALTER TABLE posts ADD COLUMN enlace TEXT;
ALTER TABLE posts ADD COLUMN publicado_por TEXT;
-- Marca el momento en que se empezó a publicar: si la app se cae a medias, no se reintenta a ciegas.
ALTER TABLE posts ADD COLUMN intento_en TEXT;
`,
  },
  {
    id: 3,
    name: "fuentes_con_tipo",
    sql: /* sql */ `
-- Datos propios de cada fuente (por ejemplo, hasta qué post de X ya se leyó).
ALTER TABLE sources ADD COLUMN datos_json TEXT NOT NULL DEFAULT '{}';
`,
  },
  {
    id: 4,
    name: "estilo_de_marca",
    sql: /* sql */ `
-- Decisiones de estilo de las imágenes (por ejemplo, fotos en blanco y negro).
ALTER TABLE brands ADD COLUMN estilo_json TEXT NOT NULL DEFAULT '{}';
`,
  },
  {
    id: 5,
    name: "revision_de_calidad",
    sql: /* sql */ `
-- Resultado de la revisión automática de un post (calificación y observaciones).
ALTER TABLE posts ADD COLUMN revision_json TEXT;
`,
  },
  {
    id: 6,
    name: "tareas",
    sql: /* sql */ `
-- Trabajos largos que corren en segundo plano (buscar topics, revisar un post…). La interfaz los
-- muestra en un aviso flotante hasta que terminan y alguien lo cierra.
CREATE TABLE tareas (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER REFERENCES brands(id) ON DELETE CASCADE,
  clave TEXT NOT NULL DEFAULT '',
  titulo TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'corriendo' CHECK (estado IN ('corriendo','lista','fallida')),
  mensaje TEXT NOT NULL DEFAULT '',
  enlace TEXT NOT NULL DEFAULT '',
  visto INTEGER NOT NULL DEFAULT 0,
  creado_en TEXT NOT NULL DEFAULT (datetime('now')),
  terminado_en TEXT
);
`,
  },
  {
    id: 7,
    name: "propuestas_de_semana",
    sql: /* sql */ `
-- Una semana propuesta por Claude que todavía no se acepta. Sus posts existen pero no aparecen en el
-- calendario ni en las listas hasta que alguien la acepta (ahí se les quita propuesta_id).
CREATE TABLE propuestas (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  semana TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'abierta' CHECK (estado IN ('abierta','aceptada','descartada')),
  creado_por TEXT NOT NULL DEFAULT '',
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);
ALTER TABLE posts ADD COLUMN propuesta_id INTEGER REFERENCES propuestas(id) ON DELETE SET NULL;
`,
  },
  {
    id: 8,
    name: "meter_gol",
    sql: /* sql */ `
-- "Meter gol": el post cierra conectando el tema con lo que hace la marca ("En <marca>…").
ALTER TABLE posts ADD COLUMN gol INTEGER NOT NULL DEFAULT 0;
`,
  },
];
