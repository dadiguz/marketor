import { cache } from "react";
import { connection } from "next/server";
import { auth } from "@/auth";
import { get, insert, run } from "./db";

/** Persona que hace algo en la app (o el bot), como se guarda en la tabla usuarios. */
/** Quién pidió algo: basta el nombre y el id. */
export type Autor = { nombre: string; id: number | null };

export type Usuario = { id: number; nombre: string; email: string; foto: string; tipo: "persona" | "bot" };

export class SinSesion extends Error {
  constructor() {
    super("Tu sesión terminó. Vuelve a entrar.");
  }
}

/** Quién está usando la app. Lanza SinSesion si no hay sesión: las acciones no dependen solo del proxy. */
export const quien = cache(async (): Promise<Usuario> => {
  // Siempre dentro de la petición: auth() usa valores aleatorios (puede renovar la cookie) y no
  // puede correr al prerenderizar.
  await connection();
  const s = await auth();
  const email = s?.user?.email?.toLowerCase();
  if (!email) throw new SinSesion();
  const nombre = s!.user?.name || email.split("@")[0];
  const foto = s!.user?.image || "";
  const tipo = email.startsWith("bot@") ? "bot" : "persona";
  const previo = await get<Usuario>("SELECT id, nombre, email, foto, tipo FROM usuarios WHERE email = ?", email);
  if (previo) {
    if (previo.nombre !== nombre || previo.foto !== foto) await run("UPDATE usuarios SET nombre = ?, foto = ?, ultimo_acceso = datetime('now') WHERE id = ?", nombre, foto, previo.id);
    return { ...previo, nombre, foto };
  }
  const id = await insert("INSERT INTO usuarios (email, nombre, foto, tipo) VALUES (?, ?, ?, ?) ON CONFLICT (email) DO UPDATE SET nombre = excluded.nombre", email, nombre, foto, tipo);
  return { id, nombre, email, foto, tipo };
});

/** Lo mismo, pero null en vez de error (para pantallas). */
export async function quienSiHay(): Promise<Usuario | null> {
  try {
    return await quien();
  } catch {
    return null;
  }
}

export const usuarioPorId = (id: number | null | undefined) => (id ? get<Usuario>("SELECT id, nombre, email, foto, tipo FROM usuarios WHERE id = ?", id) : Promise.resolve(undefined));

/** Para rutas de /api: null si hay sesión, o la respuesta 401 que hay que devolver. */
export async function exigirSesion(): Promise<Response | null> {
  return (await quienSiHay()) ? null : Response.json({ error: "Inicia sesión." }, { status: 401 });
}
