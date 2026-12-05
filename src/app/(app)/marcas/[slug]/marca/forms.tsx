"use client";

import { conectarMeta, guardarMarca, guardarPublicacion, guardarRedes } from "@/app/actions";
import { FormMessage, StatefulForm } from "@/components/client";
import type { BrandDoc } from "@/lib/marca";

const COLORES: [keyof BrandDoc["colores"], string][] = [
  ["fondo", "Fondo oscuro"],
  ["texto", "Texto sobre oscuro"],
  ["acento", "Acento principal"],
  ["acento2", "Acento secundario"],
  ["claro", "Fondo claro"],
];

export function IdentidadForm({ slug, doc }: { slug: string; doc: BrandDoc }) {
  return (
    <StatefulForm action={guardarMarca.bind(null, slug)} className="space-y-4">
      {(state, pending) => (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="nombre">Nombre</label>
              <input id="nombre" name="nombre" className="input" defaultValue={doc.nombre} required />
            </div>
            <div>
              <label className="label" htmlFor="sitio">Sitio web</label>
              <input id="sitio" name="sitio" className="input" defaultValue={doc.sitio} placeholder="https://…" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="descripcion">Qué hace la empresa y para quién</label>
            <textarea id="descripcion" name="descripcion" className="textarea" rows={3} defaultValue={doc.descripcion} />
          </div>
          <div>
            <label className="label" htmlFor="voz">Voz: cómo habla la marca</label>
            <textarea id="voz" name="voz" className="textarea" rows={3} defaultValue={doc.voz} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="si">Lo que sí puede afirmar (uno por línea)</label>
              <textarea id="si" name="si" className="textarea" rows={7} defaultValue={doc.si.join("\n")} />
            </div>
            <div>
              <label className="label" htmlFor="no">Lo que nunca debe afirmar (uno por línea)</label>
              <textarea id="no" name="no" className="textarea" rows={7} defaultValue={doc.no.join("\n")} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="pilares">Pilares de contenido, opcionales (uno por línea, “Nombre: descripción”)</label>
            <textarea id="pilares" name="pilares" className="textarea" rows={5} defaultValue={doc.pilares.map((p) => (p.descripcion ? `${p.nombre}: ${p.descripcion}` : p.nombre)).join("\n")} />
          </div>
          <div className="grid gap-4 sm:grid-cols-5">
            {COLORES.map(([k, label]) => (
              <div key={k}>
                <label className="label" htmlFor={`color_${k}`}>
                  <span className="h-3.5 w-3.5 rounded-full border border-line-strong" style={{ background: doc.colores[k] }} aria-hidden="true" /> {label}
                </label>
                <input id={`color_${k}`} name={`color_${k}`} className="input font-mono" defaultValue={doc.colores[k]} pattern="#[0-9a-fA-F]{6}" />
              </div>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="fuenteTitulos">Tipografía de títulos</label>
              <input id="fuenteTitulos" name="fuenteTitulos" className="input" defaultValue={doc.fuenteTitulos} placeholder="Nombre en Google Fonts, por ejemplo Manrope" />
            </div>
            <div>
              <label className="label" htmlFor="fuenteTexto">Tipografía de texto</label>
              <input id="fuenteTexto" name="fuenteTexto" className="input" defaultValue={doc.fuenteTexto} placeholder="Por ejemplo Plus Jakarta Sans" />
            </div>
          </div>
          <label className="flex items-start gap-2.5 text-sm">
            <input type="checkbox" name="fotosBn" defaultChecked={doc.fotosBn} className="mt-1 accent-[var(--accent)]" />
            <span>Poner en blanco y negro las fotos de las imágenes</span>
          </label>
          <label className="flex items-start gap-2.5 text-sm">
            <input type="checkbox" name="diagramasVivos" defaultChecked={doc.diagramasVivos} className="mt-1 accent-[var(--accent)]" />
            <span>Diagramas de cajas y flechas en estilo vivo: cajas de colores con contorno oscuro y letra de código. Apagado, van sobrios, con los colores y la tipografía de la marca.</span>
          </label>
          <div className="flex flex-wrap items-center gap-4">
            <button className="btn btn-primary" disabled={pending}>{pending ? "Guardando…" : "Guardar identidad"}</button>
            <FormMessage state={state} />
          </div>
        </>
      )}
    </StatefulForm>
  );
}

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

export function RedesForm({ slug, redes, nombres, idiomas }: { slug: string; redes: BrandDoc["redes"]; nombres: Record<string, string>; idiomas: [string, string][] }) {
  return (
    <StatefulForm action={guardarRedes.bind(null, slug)} className="space-y-4">
      {(state, pending) => (
        <>
          <div className="card divide-y divide-line">
            {Object.keys(nombres).map((red) => {
              const r = redes.find((x) => x.red === red);
              return (
                <fieldset key={red} className="grid gap-x-6 gap-y-3 p-4 sm:grid-cols-[9rem_1fr]">
                  <legend className="sr-only">{nombres[red]}</legend>
                  <label className="flex items-center gap-2 font-medium">
                    <input type="checkbox" name={`${red}_activa`} defaultChecked={r?.activa ?? false} className="accent-[var(--accent)]" /> {nombres[red]}
                  </label>
                  <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
                    <div>
                      <label className="label" htmlFor={`${red}_idioma`}>Idioma</label>
                      <select id={`${red}_idioma`} name={`${red}_idioma`} className="select select-sm w-32" defaultValue={r?.idioma ?? "es"}>
                        {idiomas.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </div>
                    <div>
                      <span className="label">Días en que publica</span>
                      <div className="flex gap-2.5">
                        {DIAS.map((d, i) => (
                          <label key={d} className="flex items-center gap-1 text-xs">
                            <input type="checkbox" name={`${red}_dia_${i + 1}`} defaultChecked={r?.dias.includes(i + 1) ?? false} className="accent-[var(--accent)]" /> {d}
                          </label>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="label" htmlFor={`${red}_hora`}>Hora</label>
                      <input id={`${red}_hora`} name={`${red}_hora`} type="time" className="input input-sm w-28" defaultValue={r?.hora ?? "10:00"} />
                    </div>
                    <div>
                      <label className="label" htmlFor={`${red}_aprobacion`}>Aprobación</label>
                      <select id={`${red}_aprobacion`} name={`${red}_aprobacion`} className="select select-sm w-64" defaultValue={r?.aprobacion === false ? "automatica" : "humana"}>
                        <option value="humana">Una persona aprueba cada post</option>
                        <option value="automatica">Los posts generados quedan aprobados</option>
                      </select>
                    </div>
                  </div>
                </fieldset>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button className="btn btn-primary" disabled={pending}>{pending ? "Guardando…" : "Guardar redes"}</button>
            <FormMessage state={state} />
          </div>
        </>
      )}
    </StatefulForm>
  );
}

export function ConectarMetaForm({ slug }: { slug: string }) {
  return (
    <StatefulForm action={conectarMeta.bind(null, slug)} className="space-y-3">
      {(state, pending) => (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="appId">App ID</label>
              <input id="appId" name="appId" className="input font-mono" autoComplete="off" inputMode="numeric" required />
            </div>
            <div>
              <label className="label" htmlFor="appSecret">App Secret</label>
              <input id="appSecret" name="appSecret" type="password" className="input font-mono" autoComplete="off" required />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="token">Token de usuario (del Explorador de la Graph API)</label>
            <input id="token" name="token" type="password" className="input font-mono" autoComplete="off" required />
          </div>
          <div>
            <label className="label" htmlFor="pagina">Página (solo si administras varias: su nombre exacto)</label>
            <input id="pagina" name="pagina" className="input" autoComplete="off" />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button className="btn btn-primary" disabled={pending}>{pending ? "Conectando…" : "Conectar"}</button>
            <FormMessage state={state} />
          </div>
        </>
      )}
    </StatefulForm>
  );
}

export function PublicacionForm({ slug, auto, conInstagram }: { slug: string; auto: { facebook: boolean; instagram: boolean }; conInstagram: boolean }) {
  return (
    <StatefulForm action={guardarPublicacion.bind(null, slug)} className="space-y-3">
      {(state, pending) => (
        <>
          <label className="flex items-start gap-2.5 text-sm">
            <input type="checkbox" name="auto_facebook" defaultChecked={auto.facebook} className="mt-1 accent-[var(--accent)]" />
            <span>Publicar solo en Facebook los posts aprobados, a su fecha y hora</span>
          </label>
          <label className={`flex items-start gap-2.5 text-sm ${conInstagram ? "" : "text-ink-3"}`}>
            <input type="checkbox" name="auto_instagram" defaultChecked={auto.instagram} disabled={!conInstagram} className="mt-1 accent-[var(--accent)]" />
            <span>Publicar solo en Instagram los posts aprobados, a su fecha y hora{conInstagram ? "" : " (la página no tiene Instagram vinculado)"}</span>
          </label>
          <div className="flex flex-wrap items-center gap-4">
            <button className="btn" disabled={pending}>{pending ? "Guardando…" : "Guardar publicación automática"}</button>
            <FormMessage state={state} />
          </div>
        </>
      )}
    </StatefulForm>
  );
}
