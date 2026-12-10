"use client";

import Link from "next/link";
import { useEffect } from "react";
import type { De, Miembro } from "@/lib/responsables";
import { Avatar } from "./persona";
import { FILTRO_PERSONAS } from "./guardado";

/**
 * "Míos", los avatares del equipo y "Sin responsable": filtra la lista por quién lleva cada cosa (?de=).
 * La elección se guarda en el navegador y el menú lateral la lleva a Pendientes, Calendario, Posts, Anuncios y Marcas.
 */
export function PersonaFilter({ equipo, yo, activo, ruta, query = {} }: { equipo: Miembro[]; yo: number | null; activo: De; ruta: string; query?: Record<string, string> }) {
  // Llegar con ?de= (por ejemplo desde el menú) también cuenta como elegirlo.
  useEffect(() => {
    if (activo !== null) FILTRO_PERSONAS.write(String(activo));
  }, [activo]);
  const href = (de: De) => {
    const q = new URLSearchParams(query);
    if (de !== null) q.set("de", String(de));
    const s = q.toString();
    return s ? `${ruta}?${s}` : ruta;
  };
  const elegir = (de: De) => () => FILTRO_PERSONAS.write(de === null ? null : String(de));
  const otros = equipo.filter((p) => p.id !== yo);
  const pill = (on: boolean) => `rounded-full border px-2.5 py-0.5 text-xs ${on ? "border-ink bg-surface text-ink" : "border-line-strong text-ink-2 hover:bg-[#efede5]"}`;
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-tutorial="filtro-personas" role="group" aria-label="Filtrar por responsable">
      {yo !== null && (
        <Link href={href(activo === yo ? null : yo)} onClick={elegir(activo === yo ? null : yo)} aria-pressed={activo === yo} className={pill(activo === yo)} data-tutorial="filtro-mios">
          Míos
        </Link>
      )}
      {otros.length > 0 && (
        <span className="flex items-center -space-x-1">
          {otros.map((p) => (
            <Link
              key={p.id}
              href={href(activo === p.id ? null : p.id)}
              onClick={elegir(activo === p.id ? null : p.id)}
              aria-pressed={activo === p.id}
              aria-label={`De ${p.nombre}`}
              title={`De ${p.nombre}`}
              className={`inline-flex rounded-full ring-2 transition hover:z-10 hover:-translate-y-px ${activo === p.id ? "z-10 ring-ink" : "ring-surface"} ${activo !== null && activo !== p.id ? "opacity-45 hover:opacity-100" : ""}`}
            >
              <Avatar nombre={p.nombre} foto={p.foto} size={22} />
            </Link>
          ))}
        </span>
      )}
      <Link href={href(activo === "nadie" ? null : "nadie")} onClick={elegir(activo === "nadie" ? null : "nadie")} aria-pressed={activo === "nadie"} className={pill(activo === "nadie")}>
        Sin responsable
      </Link>
      {activo !== null && (
        <Link href={href(null)} onClick={elegir(null)} className="px-1 text-xs text-ink-3 underline underline-offset-4 hover:text-ink">
          Ver todos
        </Link>
      )}
    </div>
  );
}
