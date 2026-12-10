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
