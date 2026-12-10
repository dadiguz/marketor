"use client";

import { proponerSemana } from "@/app/actions";
import { FormMessage, StatefulForm } from "@/components/client";
import { Info } from "@/components/info";

/** Elegir qué semana proponer. La propuesta se revisa en su pestaña antes de entrar al calendario. */
export function SemanaForm({ slug, semanas }: { slug: string; semanas: { lunes: string; label: string; faltan: number }[] }) {
  const primera = semanas.find((s) => s.faltan > 0)?.lunes ?? semanas[0]?.lunes;
  return (
    <StatefulForm action={proponerSemana.bind(null, slug)} className="card mb-6 space-y-3 p-4" tutorial="proponer-semana">
      {(state, pending) => (
        <>
          <p className="flex items-center gap-1.5 text-sm font-medium">Proponer semana con Claude <Info>Arma un post por cada día de publicación que esté vacío, con tus topics sin usar o con temas nuevos. Primero la ves como propuesta; nada entra al calendario hasta que la aceptes.</Info></p>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="label" htmlFor="semana">Semana</label>
              <select id="semana" name="semana" className="select w-80 max-w-full" defaultValue={primera}>
                {semanas.map((s) => (
                  <option key={s.lunes} value={s.lunes} disabled={s.faltan === 0}>
                    {s.label} · {s.faltan ? `faltan ${s.faltan} post(s)` : "completa"}
                  </option>
                ))}
              </select>
            </div>
            <div className="pb-2"><label className="flex items-center gap-1.5 text-sm" title="El texto cierra conectando el tema con lo que hace la marca">
              <input type="checkbox" name="gol" className="accent-[var(--accent)]" /> Meter gol (mencionar a la marca)
            </label></div>
            <button className="btn btn-primary" disabled={pending}>{pending ? "Enviando…" : "Proponer semana"}</button>
          </div>
          <FormMessage state={state} />
        </>
      )}
    </StatefulForm>
  );
}
