"use client";

import { useState } from "react";
import { FormMessage, StatefulForm, CopyButton } from "@/components/client";
import type { FormState } from "@/app/actions";
import type { CopyAd } from "@/lib/ads";

type Accion = (s: FormState, fd: FormData) => Promise<FormState>;

/** Campo de texto con contador contra el límite de la plataforma. */
function Campo({ id, label, defecto, limite, filas = 1 }: { id: string; label: string; defecto: string; limite?: number; filas?: number }) {
  const [v, setV] = useState(defecto);
  const largo = filas > 1 && !limite ? 0 : v.length;
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
        {limite ? <span className={`ml-auto text-xs ${largo > limite ? "text-bad" : "text-ink-3"}`}>{largo}/{limite}</span> : null}
        <CopyButton text={v} label="Copiar" className="btn btn-sm btn-quiet ml-2" />
      </label>
      {filas > 1 ? (
        <textarea id={id} name={id} className="textarea" rows={filas} value={v} onChange={(e) => setV(e.target.value)} />
      ) : (
        <input id={id} name={id} className="input" value={v} onChange={(e) => setV(e.target.value)} />
      )}
    </div>
  );
}

export function TextosForm({ action, copy, version, limites, ctasMeta, ctasLinkedin }: { action: Accion; copy: CopyAd; version: number; limites: { meta: Record<string, number>; linkedin: Record<string, number>; google: Record<string, number> }; ctasMeta: readonly string[]; ctasLinkedin: readonly string[] }) {
  const [tab, setTab] = useState<"meta" | "linkedin" | "google">("meta");
  const pestana = (k: typeof tab, label: string) => (
    <button type="button" onClick={() => setTab(k)} aria-pressed={tab === k} className={`btn btn-sm ${tab === k ? "border-ink bg-ink text-white hover:bg-ink" : ""}`}>{label}</button>
  );
  return (
    <StatefulForm action={action} className="space-y-4">
      {(state, pending) => (
        <>
          {/* La versión que se abrió: si otra persona guardó después, el guardado avisa en vez de pisarla. */}
          <input type="hidden" name="version" value={version} />
          <div className="flex flex-wrap gap-2" role="group" aria-label="Plataforma">
            {pestana("meta", "Meta")}
            {pestana("linkedin", "LinkedIn")}
            {pestana("google", "Google")}
          </div>
          <div className={tab === "meta" ? "space-y-3" : "hidden"}>
            <Campo id="meta_texto" label="Texto principal" defecto={copy.meta.texto_principal} limite={limites.meta.texto_principal} filas={3} />
            <Campo id="meta_titular" label="Titular" defecto={copy.meta.titular} limite={limites.meta.titular} />
            <Campo id="meta_descripcion" label="Descripción" defecto={copy.meta.descripcion} limite={limites.meta.descripcion} />
            <div>
              <label className="label" htmlFor="meta_cta">Botón</label>
              <select id="meta_cta" name="meta_cta" className="select" defaultValue={copy.meta.cta}>
                {ctasMeta.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
          </div>
          <div className={tab === "linkedin" ? "space-y-3" : "hidden"}>
            <Campo id="li_texto" label="Texto introductorio" defecto={copy.linkedin.texto} limite={limites.linkedin.texto} filas={3} />
            <Campo id="li_titular" label="Titular" defecto={copy.linkedin.titular} limite={limites.linkedin.titular} />
            <Campo id="li_descripcion" label="Descripción" defecto={copy.linkedin.descripcion} limite={limites.linkedin.descripcion} />
            <div>
              <label className="label" htmlFor="li_cta">Botón</label>
              <select id="li_cta" name="li_cta" className="select" defaultValue={copy.linkedin.cta}>
                {ctasLinkedin.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
          </div>
          <div className={tab === "google" ? "space-y-3" : "hidden"}>
            <Campo id="g_titulares" label={`Titulares, uno por línea (máx. ${limites.google.titular} cada uno)`} defecto={copy.google.titulares.join("\n")} filas={5} />
            <Campo id="g_titular_largo" label="Titular largo" defecto={copy.google.titular_largo} limite={limites.google.titular_largo} />
            <Campo id="g_descripciones" label={`Descripciones, una por línea (máx. ${limites.google.descripcion} cada una)`} defecto={copy.google.descripciones.join("\n")} filas={4} />
            <Campo id="g_empresa" label="Nombre de la empresa" defecto={copy.google.nombre_empresa} limite={limites.google.nombre_empresa} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn" disabled={pending}>{pending ? "Guardando…" : "Guardar textos"}</button>
            <FormMessage state={state} />
          </div>
        </>
      )}
    </StatefulForm>
  );
}

/** Comentario libre: Claude rehace la variante con lo que se le pide. */
export function CorregirForm({ action }: { action: Accion }) {
  return (
    <StatefulForm action={action} className="space-y-2">
      {(state, pending) => (
        <>
          <label className="label" htmlFor="comentario">¿Qué le cambiarías a esta variante?</label>
          <div className="flex flex-wrap items-start gap-2">
            <textarea id="comentario" name="comentario" rows={2} required minLength={3} maxLength={1000} className="input min-w-0 flex-1 basis-64" placeholder="Ej. Otra foto, titular más directo, fondo claro." readOnly={pending} />
            <button className="btn btn-primary" disabled={pending}>{pending ? "Enviando…" : "Corregir"}</button>
          </div>
          <FormMessage state={state} />
        </>
      )}
    </StatefulForm>
  );
}
