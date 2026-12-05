"use client";

import { useState } from "react";
import { agregarFuente, crearTopic, generar, proponerTopics } from "@/app/actions";
import { FormMessage, StatefulForm } from "@/components/client";
import { Info } from "@/components/info";

export function NuevoTopic({ slug, tipos, pilares }: { slug: string; tipos: [string, string][]; pilares: { id: number; nombre: string }[] }) {
  return (
    <StatefulForm action={crearTopic.bind(null, slug)} className="card space-y-4 p-5">
      {(state, pending) => (
        <>
          <div>
            <label className="label" htmlFor="t-titulo">Tema</label>
            <input id="t-titulo" name="titulo" className="input" placeholder="De qué quieres publicar" maxLength={200} required key={state?.ok ? state.message : "t"} />
          </div>
          <details>
            <summary className="cursor-pointer text-sm text-ink-2 hover:text-ink">Más opciones: tipo de post, pilar, enlace y notas</summary>
            <div className="space-y-4 pt-4">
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
            </div>
          </details>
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
          <label className="flex items-center gap-1.5 text-sm" title="El texto cierra conectando el tema con lo que hace la marca">
              <input type="checkbox" name="gol" className="accent-[var(--accent)]" /> Meter gol (mencionar a la marca)
            </label>
          <button className="btn btn-sm btn-primary" disabled={pending}>{pending ? "Enviando…" : "Generar posts"}</button>
          <FormMessage state={state} />
        </>
      )}
    </StatefulForm>
  );
}

const AYUDA: Record<string, { placeholder: string; nota: string }> = {
  rss: { placeholder: "Dirección del RSS: https://…", nota: "Gratis. Sirve cualquier blog o medio, y también el RSS de tus marcadores de daily.dev." },
  dailydev: { placeholder: "Tag (solo si eliges “Un tag”), por ejemplo ai", nota: "Usa tu token de daily.dev (Ajustes). Las cuentas gratis tienen 200 solicitudes cada 30 días; cada lectura gasta una." },
  x: { placeholder: "Enlace de una lista de X, o una cuenta: @usuario", nota: "Usa el Bearer Token de tu app de X (Ajustes). X cobra por cada post leído, así que estas fuentes solo se leen cuando lo pides." },
};

export function NuevaFuente({ slug, dailydev }: { slug: string; dailydev: [string, string][] }) {
  const [tipo, setTipo] = useState("rss");
  const [que, setQue] = useState("bookmarks");
  const sinValor = tipo === "dailydev" && que !== "tag";
  return (
    <StatefulForm action={agregarFuente.bind(null, slug)} className="space-y-2">
      {(state, pending) => (
        <>
          <div className="flex flex-wrap items-start gap-2">
            <label className="sr-only" htmlFor="f-tipo">Tipo de fuente</label>
            <select id="f-tipo" name="tipo" className="select w-36" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="rss">RSS</option>
              <option value="dailydev">daily.dev</option>
              <option value="x">X</option>
            </select>
            {tipo === "dailydev" && (
              <>
                <label className="sr-only" htmlFor="f-dailydev">Qué leer de daily.dev</label>
                <select id="f-dailydev" name="dailydev" className="select w-48" value={que} onChange={(e) => setQue(e.target.value)}>
                  {dailydev.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  <option value="tag">Un tag</option>
                </select>
              </>
            )}
            {!sinValor && (
              <>
                <label className="sr-only" htmlFor="f-valor">{AYUDA[tipo].placeholder}</label>
                <input id="f-valor" name="valor" className="input min-w-0 flex-1" placeholder={AYUDA[tipo].placeholder} required />
              </>
            )}
            <label className="sr-only" htmlFor="f-nombre">Nombre de la fuente</label>
            <input id="f-nombre" name="nombre" className="input w-44" placeholder="Nombre (opcional)" />
            <button className="btn" disabled={pending}>{pending ? "Agregando…" : "Agregar fuente"}</button>
          </div>
          <p className="text-xs text-ink-3">{AYUDA[tipo].nota}</p>
          <FormMessage state={state} />
        </>
      )}
    </StatefulForm>
  );
}

/** Claude busca en la web, cruza con las fuentes guardadas y deja los topics que se le pidan. */
export function ProponerForm({ slug, max }: { slug: string; max: number }) {
  return (
    <StatefulForm action={proponerTopics.bind(null, slug)} className="card space-y-3 p-5">
      {(state, pending) => (
        <>
          <p className="flex items-center gap-1.5 text-sm font-medium">Proponer topics con Claude <Info>Claude busca en la web qué se está hablando, lo cruza con tus fuentes guardadas y deja los temas con sus enlaces. Los sitios que encuentra se guardan como fuentes.</Info></p>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="label" htmlFor="p-cuantos">Cuántos topics</label>
              <input id="p-cuantos" name="cuantos" type="number" min={1} max={max} step={1} defaultValue={3} required className="input w-24" />
            </div>
            <button className="btn btn-primary" disabled={pending}>{pending ? "Enviando…" : "Proponer topics"}</button>
          </div>
          <FormMessage state={state} />
        </>
      )}
    </StatefulForm>
  );
}
