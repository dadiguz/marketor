"use client";

import { agregarFuente, crearTopic, generar } from "@/app/actions";
import { FormMessage, StatefulForm } from "@/components/client";

export function NuevoTopic({ slug, tipos, pilares }: { slug: string; tipos: [string, string][]; pilares: { id: number; nombre: string }[] }) {
  return (
    <StatefulForm action={crearTopic.bind(null, slug)} className="card space-y-4 p-5">
      {(state, pending) => (
        <>
          <div>
            <label className="label" htmlFor="t-titulo">Tema</label>
            <input id="t-titulo" name="titulo" className="input" placeholder="De qué quieres publicar" maxLength={200} required key={state?.ok ? state.message : "t"} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="t-tipo">Tipo de post</label>
              <select id="t-tipo" name="tipo" className="select" defaultValue="actualidad">
                {tipos.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="t-pilar">Pilar (opcional)</label>
              <select id="t-pilar" name="pilar" className="select" defaultValue="">
                <option value="">Sin pilar</option>
                {pilares.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="t-url">Enlace a la fuente (opcional)</label>
              <input id="t-url" name="url" type="url" className="input" placeholder="https://…" key={state?.ok ? `u${state.message}` : "u"} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="t-notas">Notas (opcional): ángulo, datos o lo que debe decir</label>
            <textarea id="t-notas" name="notas" className="textarea" rows={2} key={state?.ok ? `n${state.message}` : "n"} />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button className="btn btn-primary" disabled={pending}>{pending ? "Agregando…" : "Agregar topic"}</button>
            <FormMessage state={state} />
          </div>
        </>
      )}
    </StatefulForm>
  );
}

export function GenerarForm({ slug, topicId, redes }: { slug: string; topicId: number; redes: { red: string; nombre: string }[] }) {
  return (
    <StatefulForm action={generar.bind(null, slug, topicId)} className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {(state, pending) => (
        <>
          {redes.map((r) => (
            <label key={r.red} className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" name={`red_${r.red}`} defaultChecked className="accent-[var(--accent)]" /> {r.nombre}
            </label>
          ))}
          <button className="btn btn-sm btn-primary" disabled={pending}>{pending ? "Enviando…" : "Generar posts"}</button>
          <FormMessage state={state} />
        </>
      )}
    </StatefulForm>
  );
}

export function NuevaFuente({ slug }: { slug: string }) {
  return (
    <StatefulForm action={agregarFuente.bind(null, slug)} className="flex flex-wrap items-start gap-2">
      {(state, pending) => (
        <>
          <label className="sr-only" htmlFor="f-nombre">Nombre de la fuente</label>
          <input id="f-nombre" name="nombre" className="input w-44" placeholder="Nombre (opcional)" />
          <label className="sr-only" htmlFor="f-url">Dirección del RSS</label>
          <input id="f-url" name="url" type="url" className="input min-w-0 flex-1" placeholder="Dirección del RSS: https://…" required />
          <button className="btn" disabled={pending}>{pending ? "Leyendo…" : "Agregar fuente"}</button>
          <div className="w-full"><FormMessage state={state} /></div>
        </>
      )}
    </StatefulForm>
  );
}
