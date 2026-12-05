"use client";

import { crearPostManual, proponerPostsDe } from "@/app/actions";
import { FormMessage, StatefulForm } from "@/components/client";
import { Info } from "@/components/info";

export function PostEnBlanco({ slug, redes }: { slug: string; redes: { red: string; nombre: string }[] }) {
  return (
    <StatefulForm action={crearPostManual.bind(null, slug)} className="flex flex-wrap items-center gap-2">
      {(state, pending) => (
        <>
          <label className="sr-only" htmlFor="red-nueva">Red del post nuevo</label>
          <select id="red-nueva" name="red" className="select w-40">
            {redes.map((r) => <option key={r.red} value={r.red}>{r.nombre}</option>)}
          </select>
          <button className="btn" disabled={pending}>{pending ? "Creando…" : "Crear post en blanco"}</button>
          <FormMessage state={state} />
        </>
      )}
    </StatefulForm>
  );
}

/** Claude propone posts: toma topics sin usar y, si faltan, busca temas nuevos. */
export function ProponerPosts({ slug, redes, max }: { slug: string; redes: { red: string; nombre: string }[]; max: number }) {
  return (
    <StatefulForm action={proponerPostsDe.bind(null, slug)} className="card mb-6 space-y-3 p-4">
      {(state, pending) => (
        <>
          <p className="flex items-center gap-1.5 text-sm font-medium">Proponer posts con Claude <Info>Usa tus topics sin usar y, si faltan, busca temas nuevos en la web. Cada tema sale en las redes marcadas.</Info></p>
          <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
            <div>
              <label className="label" htmlFor="pp-cuantos">Cuántos temas</label>
              <input id="pp-cuantos" name="cuantos" type="number" min={1} max={max} step={1} defaultValue={3} required className="input w-24" />
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pb-2">
              {redes.map((r) => (
                <label key={r.red} className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" name={`red_${r.red}`} defaultChecked className="accent-[var(--accent)]" /> {r.nombre}
                </label>
              ))}
            </div>
            <div className="pb-2"><label className="flex items-center gap-1.5 text-sm" title="El texto cierra conectando el tema con lo que hace la marca">
              <input type="checkbox" name="gol" className="accent-[var(--accent)]" /> Meter gol (mencionar a la marca)
            </label></div>
            <button className="btn btn-primary" disabled={pending}>{pending ? "Enviando…" : "Proponer posts"}</button>
          </div>
          <FormMessage state={state} />
        </>
      )}
    </StatefulForm>
  );
}
