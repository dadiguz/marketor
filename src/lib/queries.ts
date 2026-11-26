import { io } from "next/cache";
import { all } from "./db";
import { getBrand, type Brand } from "./marca";
import { hoy } from "./fechas";

/** Lecturas para las pantallas. `io()` saca estas lecturas del prerender (SQLite es síncrono). */

export type SidebarBrand = { slug: string; nombre: string; borradores: number; topics: number; generando: number; hoy: number };

export async function sidebarBrands(): Promise<SidebarBrand[]> {
  await io();
  return all<SidebarBrand>(
    `SELECT b.slug, b.nombre,
      (SELECT COUNT(*) FROM posts p WHERE p.brand_id = b.id AND p.estado IN ('borrador','fallido')) AS borradores,
      (SELECT COUNT(*) FROM topics t WHERE t.brand_id = b.id AND t.estado = 'nuevo') AS topics,
      (SELECT COUNT(*) FROM posts p WHERE p.brand_id = b.id AND p.estado = 'generando') AS generando,
      (SELECT COUNT(*) FROM posts p WHERE p.brand_id = b.id AND p.estado = 'aprobado' AND p.fecha <= ?) AS hoy
     FROM brands b ORDER BY b.id`,
    hoy(),
  );
}

export async function marcaDe(slug: string): Promise<Brand | undefined> {
  await io();
  return getBrand(decodeURIComponent(slug));
}
