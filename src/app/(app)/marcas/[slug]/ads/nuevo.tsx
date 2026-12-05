"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Info } from "@/components/info";
import { toast } from "@/components/toaster";
import { avisarTarea } from "@/components/tareas";

type Op = [string, string][];

/** Formulario de anuncio nuevo: va por fetch porque lleva imágenes (las acciones tienen tope de 1 MB). */
export function NuevoAd({ slug, objetivos, plataformas }: { slug: string; objetivos: Op; plataformas: Op }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [archivos, setArchivos] = useState<string[]>([]);
  return (
    <form
      ref={form}
      className="card space-y-4 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          const r = (await fetch(`/api/marcas/${slug}/ads`, { method: "POST", body: fd })
            .then((x) => x.json())
            .catch(() => ({ error: "No se pudo enviar el anuncio." }))) as { error?: string; enlace?: string };
          if (r.error) return toast(r.error, "error");
          avisarTarea();
          toast("Generando el anuncio. El aviso de abajo te dice cuando termine.");
          form.current?.reset();
          setArchivos([]);
          if (r.enlace) router.push(r.enlace);
        });
      }}
    >
      <div>
        <label className="label" htmlFor="ad-brief">Qué quieres dar a conocer</label>
        <textarea id="ad-brief" name="brief" className="textarea" rows={3} required minLength={10} placeholder="Ej. Nuestro servicio de modernización de sistemas heredados, sin detener la operación." />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="ad-objetivo">Objetivo</label>
          <select id="ad-objetivo" name="objetivo" className="select" defaultValue="trafico">
            {objetivos.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="ad-variantes">Variantes</label>
          <select id="ad-variantes" name="variantes" className="select" defaultValue="2">
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="ad-idioma">Idioma</label>
          <select id="ad-idioma" name="idioma" className="select" defaultValue="es">
            <option value="es">Español</option>
            <option value="en">Inglés</option>
          </select>
        </div>
      </div>
      <fieldset>
        <legend className="label flex items-center gap-1.5">Plataformas <Info>Meta: cuadrado, vertical e historia. LinkedIn: horizontal y cuadrado. Google Display: horizontal y cuadrado. Los textos salen para las tres.</Info></legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {plataformas.map(([k, v]) => (
            <label key={k} className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" name={`p_${k}`} defaultChecked className="accent-[var(--accent)]" /> {v}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label className="label flex items-center gap-1.5" htmlFor="ad-base">
          Imágenes base (opcional, hasta 3) <Info>Fotos del producto, del equipo o de un evento. Claude las mira y decide si van en el anuncio; si no aportan, usa fotos libres de internet.</Info>
        </label>
        <input id="ad-base" name="base" type="file" accept="image/jpeg,image/png,image/webp" multiple className="block text-sm" onChange={(e) => setArchivos([...(e.target.files ?? [])].slice(0, 3).map((f) => f.name))} />
        {archivos.length > 0 && <p className="mt-1 text-xs text-ink-2">{archivos.join(" · ")}</p>}
      </div>
      <details>
        <summary className="cursor-pointer text-sm text-ink-2 hover:text-ink">Más detalles: nombre, audiencia, oferta y página de destino</summary>
        <div className="grid gap-4 pt-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="ad-nombre">Nombre interno</label>
            <input id="ad-nombre" name="nombre" className="input" maxLength={80} />
          </div>
          <div>
            <label className="label" htmlFor="ad-audiencia">Audiencia</label>
            <input id="ad-audiencia" name="audiencia" className="input" maxLength={500} placeholder="Ej. directores de TI de empresas medianas" />
          </div>
          <div>
            <label className="label" htmlFor="ad-oferta">Oferta o gancho</label>
            <input id="ad-oferta" name="oferta" className="input" maxLength={300} placeholder="Ej. diagnóstico de arquitectura sin costo" />
          </div>
          <div>
            <label className="label" htmlFor="ad-url">Página de destino</label>
            <input id="ad-url" name="url" type="url" className="input" placeholder="https://…" />
          </div>
        </div>
      </details>
      <button className="btn btn-primary" disabled={pending}>{pending ? "Enviando…" : "Generar anuncio"}</button>
    </form>
  );
}
