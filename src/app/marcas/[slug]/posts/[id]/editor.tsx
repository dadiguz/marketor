"use client";

import { useState } from "react";
import { guardarPost } from "@/app/actions";
import { FormMessage, StatefulForm } from "@/components/client";
import type { Diseno } from "@/lib/plantillas";

type Props = {
  slug: string;
  post: { id: number; titulo: string; copy: string; tipo: string; pillar_id: number | null; fecha: string | null; hora: string | null };
  diseno: Diseno;
  tipos: [string, string][];
  plantillas: [string, string][];
  pilares: { id: number; nombre: string }[];
  fotos: string[];
  bloqueado: boolean;
};

export function Editor({ slug, post, diseno, tipos, plantillas, pilares, fotos, bloqueado }: Props) {
  const [plantilla, setPlantilla] = useState(diseno.plantilla);
  const [copy, setCopy] = useState(post.copy);
  return (
    <StatefulForm action={guardarPost.bind(null, slug, post.id)} className="space-y-8">
      {(state, pending) => (
        <fieldset disabled={bloqueado || pending} className="space-y-8">
          <div className="space-y-4">
            <h2 className="text-sm font-medium uppercase tracking-wider text-ink-2">Texto y fecha</h2>
            <div>
              <label className="label" htmlFor="titulo">Nombre en el calendario</label>
              <input id="titulo" name="titulo" className="input" defaultValue={post.titulo} maxLength={80} />
            </div>
            <div>
              <label className="label" htmlFor="copy">Texto del post <span className="ml-auto text-xs text-ink-3">{copy.length} caracteres</span></label>
              <textarea id="copy" name="copy" className="textarea" rows={12} value={copy} onChange={(e) => setCopy(e.target.value)} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="fecha">Fecha de publicación</label>
                <input id="fecha" name="fecha" type="date" className="input" defaultValue={post.fecha ?? ""} />
              </div>
              <div>
                <label className="label" htmlFor="hora">Hora</label>
                <input id="hora" name="hora" type="time" className="input" defaultValue={post.hora ?? "10:00"} />
              </div>
              <div>
                <label className="label" htmlFor="tipo">Tipo de post</label>
                <select id="tipo" name="tipo" className="select" defaultValue={post.tipo}>
                  {tipos.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="pilar">Pilar (opcional)</label>
                <select id="pilar" name="pilar" className="select" defaultValue={post.pillar_id ?? ""}>
                  <option value="">Sin pilar</option>
                  {pilares.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-sm font-medium uppercase tracking-wider text-ink-2">Imagen</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="plantilla">Plantilla</label>
                <select id="plantilla" name="plantilla" className="select" value={plantilla} onChange={(e) => setPlantilla(e.target.value as Diseno["plantilla"])}>
                  {plantillas.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="etiqueta">Etiqueta de arriba</label>
                <input id="etiqueta" name="etiqueta" className="input" defaultValue={diseno.etiqueta} maxLength={60} />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="titular">Titular (las palabras entre *asteriscos* van en el color de acento)</label>
              <textarea id="titular" name="titular" className="textarea" rows={2} defaultValue={diseno.titular} maxLength={220} />
            </div>
            <div>
              <label className="label" htmlFor="cuerpo">Frase de apoyo (opcional)</label>
              <textarea id="cuerpo" name="cuerpo" className="textarea" rows={2} defaultValue={diseno.cuerpo} maxLength={420} />
            </div>
            <div className={plantilla === "foto" ? "" : "hidden"}>
              <label className="label" htmlFor="foto">Foto de la marca</label>
              <select id="foto" name="foto" className="select" defaultValue={diseno.foto}>
                <option value="">Elige una foto</option>
                {fotos.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
              {fotos.length === 0 && <p className="mt-1 text-xs text-ink-3">La marca no tiene fotos. Súbelas en “Marca y redes”.</p>}
            </div>
            <div className={plantilla === "carrusel" ? "space-y-3" : "hidden"}>
              <p className="text-sm text-ink-2">Láminas del carrusel (de 2 a 8). Deja en blanco el título de las que no uses.</p>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[2rem_1fr_1.6fr]">
                  <span className="pt-2 text-xs text-ink-3">{String(i + 1).padStart(2, "0")}</span>
                  <input name={`lamina_titulo_${i}`} aria-label={`Título de la lámina ${i + 1}`} className="input" placeholder="Título" defaultValue={diseno.laminas[i]?.titulo ?? ""} maxLength={90} />
                  <input name={`lamina_texto_${i}`} aria-label={`Texto de la lámina ${i + 1}`} className="input" placeholder="Texto" defaultValue={diseno.laminas[i]?.texto ?? ""} maxLength={320} />
                </div>
              ))}
              <div>
                <label className="label" htmlFor="cierre">Frase de la última lámina</label>
                <input id="cierre" name="cierre" className="input" defaultValue={diseno.cierre} maxLength={120} />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <button className="btn btn-primary">{pending ? "Guardando…" : "Guardar cambios"}</button>
            <FormMessage state={state} />
          </div>
        </fieldset>
      )}
    </StatefulForm>
  );
}
