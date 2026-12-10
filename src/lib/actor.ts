import { cache } from "react";
import { connection } from "next/server";
import { headers } from "next/headers";
import { quienSiHay } from "./sesion";
import { usuarioDeLlave, PERMISOS, type Permiso } from "./llaves";
import type { Quien } from "./servicios/comun";

/**
 * Quién hace la petición a /api/v1: un agente (`Authorization: Bearer mkt_…`) o una persona con sesión
 * (cookie). Con el header, decide la llave y no se mira la cookie.
 */
export type Actor = Quien & {
  id: number;
  email: string;
  foto: string;
  tipo: "persona" | "bot";
  permisos: Permiso[];
  /** Llave con la que entró (solo agentes). */
  llaveId?: number;
};

export const getActor = cache(async (): Promise<Actor | null> => {
  // Siempre en la petición: nada de esto puede leerse en el prerender.
  await connection();
  const bearer = (await headers()).get("authorization");
  if (bearer) {
    const m = /^Bearer\s+(mkt_\S+)$/i.exec(bearer.trim());
    const u = m ? await usuarioDeLlave(m[1]) : null;
    if (!u) return null;
    return {
      id: u.id, nombre: u.nombre || u.email.split("@")[0], email: u.email, foto: u.foto, tipo: "bot",
      permisos: u.permisos, llaveId: u.key_id, agente: true, puedePublicar: u.permisos.includes("publicar"),
    };
  }
  const s = await quienSiHay();
  if (!s) return null;
  return { id: s.id, nombre: s.nombre, email: s.email, foto: s.foto, tipo: s.tipo, permisos: [...PERMISOS], agente: false, puedePublicar: true };
});
