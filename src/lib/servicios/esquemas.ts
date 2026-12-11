import { z } from "zod";
import { REDES, TIPOS, type Red } from "../marca";

/** Esquemas de los cuerpos JSON de /api/v1 (mensajes en español, como los de la pantalla). */

export const red = z.enum(Object.keys(REDES) as [Red, ...Red[]], { message: `debe ser una de: ${Object.keys(REDES).join(", ")}.` });
export const redes = z.array(red, { message: "debe ser una lista de redes." }).min(1, "marca al menos una red.");
export const tipo = z.enum(Object.keys(TIPOS) as [string, ...string[]], { message: `debe ser uno de: ${Object.keys(TIPOS).join(", ")}.` });
export const version = z.number({ message: "falta la versión del post que revisaste (campo version)." }).int();
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "usa el formato AAAA-MM-DD.").nullable();
const hora = z.string().regex(/^\d{2}:\d{2}$/, "usa el formato HH:MM.").nullable();

export const PostNuevo = z.object({
  red,
  titulo: z.string().max(80, "máximo 80 caracteres.").optional(),
  copy: z.string().max(10000, "demasiado largo.").optional(),
  tipo: tipo.optional(),
  pilar_id: z.number().int().nullable().optional(),
  fecha: fecha.optional(),
  hora: hora.optional(),
  diseno: z.unknown().optional(),
});

export const PostCambios = z.object({
  version,
  titulo: z.string().max(80, "máximo 80 caracteres.").optional(),
  copy: z.string().max(10000, "demasiado largo.").optional(),
  tipo: tipo.optional(),
  pilar_id: z.number().int().nullable().optional(),
  fecha: fecha.optional(),
  hora: hora.optional(),
  diseno: z.unknown().optional(),
});

export const ConVersion = z.object({ version });

export const Generar = z.object({ redes, gol: z.boolean().optional() });
export const Proponer = z.object({ cuantos: z.number({ message: "di cuántos (número)." }).int(), redes, gol: z.boolean().optional() });
export const ProponerTopics = z.object({ cuantos: z.number({ message: "di cuántos (número)." }).int() });
export const Ids = z.object({ ids: z.array(z.number().int()).min(1, "manda al menos un id.").max(500) });
export const Revisar = z.object({ corregir: z.boolean().optional() });
export const Gol = z.object({ gol: z.boolean({ message: "true para meter gol, false para quitarlo." }) });
export const Responsable = z.object({ usuario_id: z.number().int().nullable() });
export const Comentario = z.object({ comentario: z.string({ message: "escribe qué quieres que cambie." }) });
export const Aplicar = z.object({ propuestas: z.union([z.literal("todas"), z.array(z.string()).min(1)]), version: version.optional() });

export const TopicNuevo = z.object({
  titulo: z.string({ message: "escribe el tema." }),
  notas: z.string().max(4000).optional(),
  tipo: tipo.default("actualidad"),
  pilar_id: z.number().int().nullable().optional(),
  url: z.string().optional(),
});

export const FuenteNueva = z.object({
  tipo: z.enum(["rss", "dailydev", "x"], { message: "debe ser rss, dailydev o x." }),
  valor: z.string().default(""),
  nombre: z.string().max(100).optional(),
  dailydev: z.string().optional(),
});

export const Leer = z.object({ confirmar_costo: z.boolean().optional(), solo_gratis: z.boolean().optional() });

const asignarA = z.number().int().nullable().optional();
const lunes = z.string({ message: "falta la semana (el lunes, AAAA-MM-DD; ver GET /marcas/{slug}/semanas)." }).regex(/^\d{4}-\d{2}-\d{2}$/, "usa el formato AAAA-MM-DD.");

export const SemanaNueva = z.object({ semana: lunes, gol: z.boolean().optional(), asignar_a: asignarA });
export const ConPropuesta = z.object({ propuesta: z.number().int().optional() });

export const plataforma = z.enum(["meta", "linkedin", "google"], { message: "debe ser meta, linkedin o google." });
export const AnuncioNuevo = z.object({
  brief: z.string({ message: "describe qué quieres dar a conocer." }),
  objetivo: z.enum(["reconocimiento", "trafico", "contactos", "ventas"], { message: "debe ser reconocimiento, trafico, contactos o ventas." }),
  plataformas: z.array(plataforma, { message: "debe ser una lista de plataformas." }).min(1, "marca al menos una plataforma."),
  variantes: z.number().int().min(1, "de 1 a 4.").max(4, "de 1 a 4.").optional(),
  nombre: z.string().max(80, "máximo 80 caracteres.").optional(),
  audiencia: z.string().max(500).optional(),
  oferta: z.string().max(300).optional(),
  url: z.string().optional(),
  idioma: z.enum(["es", "en"], { message: "debe ser es o en." }).optional(),
  asignar_a: asignarA,
});

const versionVariante = z.number({ message: "falta la versión de la variante que revisaste (campo version)." }).int();
const textos = z.string().max(2000, "demasiado largo.");
export const TextosAnuncio = z.object({
  version: versionVariante,
  meta: z.object({ texto_principal: textos, titular: textos, descripcion: textos, cta: textos }).partial().optional(),
  linkedin: z.object({ texto: textos, titular: textos, descripcion: textos, cta: textos }).partial().optional(),
  google: z.object({ titulares: z.array(textos).max(15, "máximo 15."), titular_largo: textos, descripciones: z.array(textos).max(5, "máximo 5."), nombre_empresa: textos }).partial().optional(),
});
export const AprobarAnuncio = z.object({
  versiones: z.record(z.string().regex(/^\d+$/, "las llaves son el número de variante."), z.number().int(), {
    message: "manda la versión de cada variante que revisaste, por ejemplo { \"1\": 3, \"2\": 1 }.",
  }),
});
export const RegenerarAnuncio = z.object({ variantes: z.number().int().min(1, "de 1 a 4.").max(4, "de 1 a 4.").optional() });

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "los colores van en formato #rrggbb.");
const lista = z.array(z.string().max(1000), { message: "debe ser una lista de textos." }).max(100);
export const MarcaNueva = z.object({ nombre: z.string({ message: "escribe el nombre de la marca." }).max(80, "máximo 80 caracteres."), cuenta_id: z.number().int().nullable().optional(), responsable_id: z.number().int().nullable().optional() });
export const MarcaCambios = z.object({
  nombre: z.string().max(80, "máximo 80 caracteres.").optional(),
  descripcion: z.string().max(5000).optional(),
  voz: z.string().max(5000).optional(),
  sitio: z.string().max(300).optional(),
  colores: z.object({ fondo: color, texto: color, acento: color, acento2: color, claro: color }).partial().optional(),
  fuente_titulos: z.string().max(60).optional(),
  fuente_texto: z.string().max(60).optional(),
  fotos_bn: z.boolean().optional(),
  diagramas_vivos: z.boolean().optional(),
  si: lista.optional(),
  no: lista.optional(),
  pilares: z.array(z.object({ nombre: z.string().min(1, "el pilar necesita nombre."), descripcion: z.string().max(1000).optional() })).max(30).optional(),
});
export const Redes = z.object({
  redes: z
    .array(
      z.object({
        red,
        activa: z.boolean().optional(),
        idioma: z.enum(["es", "en"], { message: "debe ser es o en." }).optional(),
        dias: z.array(z.number().int().min(1, "1 = lunes … 7 = domingo.").max(7, "1 = lunes … 7 = domingo.")).optional(),
        hora: z.string().regex(/^\d{2}:\d{2}$/, "usa el formato HH:MM.").optional(),
        aprobacion: z.boolean().optional(),
      }),
      { message: "debe ser una lista de redes." },
    )
    .min(1, "manda al menos una red."),
});
export const Cuenta = z.object({
  cuenta_id: z.number({ message: "el id de la cuenta (ver GET /cuentas) o null." }).int().nullable(),
  proveedor: z.enum(["meta", "linkedin"], { message: "debe ser meta o linkedin." }).optional(),
});
export const Publicacion = z.object({ facebook: z.boolean().optional(), instagram: z.boolean().optional(), linkedin: z.boolean().optional() });
export const Eliminar = z.object({ confirmar: z.string({ message: "para eliminar, manda confirmar con el slug de la marca." }) });
