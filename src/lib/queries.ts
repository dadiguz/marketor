import { io } from "next/cache";
import { all } from "./db";
import { getBrand, type Brand } from "./marca";
import { hoy } from "./fechas";
import { RESPONSABLE_MARCA } from "./responsables";

/** Lecturas para las pantallas. `io()` saca estas lecturas del prerender (SQLite es síncrono). */

export type SidebarBrand = {
  slug: string; nombre: string; borradores: number; topics: number; generando: number; hoy: number; ultBorrador: number; ultTopic: number; ultHoy: number;
  /** Quién lleva la marca: su responsable o, si no hay, quien la creó (si es persona). */
  responsable: number | null; responsableNombre: string | null; responsableFoto: string | null; responsableAsignado: number;
};

export async function sidebarBrands(): Promise<SidebarBrand[]> {
  await io();
  return await all<SidebarBrand>(
    `SELECT b.slug, b.nombre,
      (SELECT COUNT(*) FROM posts p WHERE p.brand_id = b.id AND p.propuesta_id IS NULL AND p.estado IN ('borrador','fallido')) AS borradores,
      (SELECT COUNT(*) FROM topics t WHERE t.brand_id = b.id AND t.estado = 'nuevo') AS topics,
      (SELECT COUNT(*) FROM posts p WHERE p.brand_id = b.id AND p.propuesta_id IS NULL AND p.estado = 'generando') AS generando,
      (SELECT COUNT(*) FROM posts p WHERE p.brand_id = b.id AND p.propuesta_id IS NULL AND p.estado = 'aprobado' AND p.fecha <= ?) AS hoy,
      -- El más reciente de cada contador: la barra lateral lo compara con lo último que se vio.
      (SELECT COALESCE(MAX(p.id), 0) FROM posts p WHERE p.brand_id = b.id AND p.propuesta_id IS NULL AND p.estado IN ('borrador','fallido')) AS "ultBorrador",
      (SELECT COALESCE(MAX(t.id), 0) FROM topics t WHERE t.brand_id = b.id AND t.estado = 'nuevo') AS "ultTopic",
      (SELECT COALESCE(MAX(p.id), 0) FROM posts p WHERE p.brand_id = b.id AND p.propuesta_id IS NULL AND p.estado = 'aprobado' AND p.fecha <= ?) AS "ultHoy",
      ur.id AS responsable, ur.nombre AS "responsableNombre", ur.foto AS "responsableFoto", (b.responsable_id IS NOT NULL) AS "responsableAsignado"
     FROM brands b LEFT JOIN usuarios ur ON ur.id = ${RESPONSABLE_MARCA("b")} ORDER BY b.id`,
    hoy(), hoy(),
  );
}

export async function marcaDe(slug: string): Promise<Brand | undefined> {
  await io();
  return await getBrand(decodeURIComponent(slug));
}
