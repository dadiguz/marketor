"use client";

import { useState } from "react";
import { guardarPost } from "@/app/actions";
import { FormMessage, StatefulForm } from "@/components/client";
import type { Diseno, Lamina } from "@/lib/plantillas";

type Props = {
  slug: string;
  post: { id: number; titulo: string; copy: string; tipo: string; pillar_id: number | null; fecha: string | null; hora: string | null; version: number };
  diseno: Diseno;
  tipos: [string, string][];
  tiposLamina: [string, string][];
  fondos: [string, string][];
  conFoto: string[];
  maxLaminas: number;
  pilares: { id: number; nombre: string }[];
  fotos: string[];
  bloqueado: boolean;
};

const AYUDA: Record<string, string> = {
  portada: "Titular grande. El texto es la frase de apoyo.",
  puntos: "Título y lista de puntos. Con foto, la foto ocupa media lámina.",
  numerada: "Un paso de una secuencia. El número lo pone la plantilla.",
  tarjeta: "Tarjeta blanca con foto, título y puntos.",
  lista: "Lista de verificación: cada punto es una fila.",
  comparacion: "Dos columnas. En el texto van sus títulos: “Antes | Después”. Cada punto es “izquierda | derecha”.",
  frase: "Frase de cierre. El texto es el llamado (por ejemplo “Escríbenos”).",
  diagrama: "Esquema que dibuja la plantilla. Cada punto es un elemento (de 3 a 5): “Nombre | detalle”. En el ciclo, el texto va al centro.",
};

export function Editor({ slug, post, diseno, tipos, tiposLamina, fondos, conFoto, maxLaminas, pilares, fotos: fotosMarca, bloqueado }: Props) {
  // Fotos subidas desde aquí se agregan a la lista sin recargar la página.
  const [fotos, setFotos] = useState(fotosMarca);
  const [subiendo, setSubiendo] = useState<number | null>(null);
  const [errorFoto, setErrorFoto] = useState<{ i: number; texto: string } | null>(null);
  const subirFoto = async (i: number, archivo: File | undefined) => {
    if (!archivo) return;
    setSubiendo(i);
    setErrorFoto(null);
    try {
      const fd = new FormData();
      fd.append("carpeta", "fotos");
      fd.append("archivos", archivo);
      const r = await fetch(`/api/marcas/${slug}/archivos`, { method: "POST", body: fd });
      const d = (await r.json().catch(() => ({}))) as { nombres?: string[]; error?: string };
      const nombre = d.nombres?.[0];
      if (!r.ok || !nombre) throw new Error(d.error || "No se pudo subir la foto. Usa JPG, PNG o WebP de hasta 25 MB.");
      setFotos((xs) => (xs.includes(nombre) ? xs : [...xs, nombre].sort()));
      setLaminas((xs) => xs.map((l, k) => (k === i ? { ...l, foto: nombre } : l)));
    } catch (e) {
      setErrorFoto({ i, texto: e instanceof Error ? e.message : "No se pudo subir la foto." });
    } finally {
      setSubiendo(null);
    }
  };
  const [copy, setCopy] = useState(post.copy);
  const [etiqueta, setEtiqueta] = useState(diseno.etiqueta);
  const [laminas, setLaminas] = useState<Lamina[]>(diseno.laminas);
  const cambiar = (i: number, c: Partial<Lamina>) => setLaminas((xs) => xs.map((l, k) => (k === i ? { ...l, ...c } : l)));
  const mover = (i: number, d: -1 | 1) =>
    setLaminas((xs) => {
      const ys = [...xs];
      [ys[i], ys[i + d]] = [ys[i + d], ys[i]];
      return ys;
    });
  const nueva: Lamina = { tipo: "puntos", fondo: "claro", titulo: "", texto: "", puntos: [], foto: "", busqueda: "", svg: "", forma: "flujo", nodos: [], flechas: [] };

  return (
    <StatefulForm action={guardarPost.bind(null, slug, post.id)} className="space-y-8">
      {(state, pending) => (
        <fieldset disabled={bloqueado || pending} className="space-y-8">
          <input type="hidden" name="diseno" value={JSON.stringify({ etiqueta, laminas })} />
          {/* Versión con la que se abrió: si alguien guarda antes, el servidor avisa en vez de pisar sus cambios. */}
          <input type="hidden" name="version" value={post.version} />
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
            <div className="grid gap-4 sm:grid-cols-2" data-tutorial="post-fecha">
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

          {/* Lo normal es pedirle los cambios a Claude; editar lámina por lámina queda a un clic. */}
          <details className="rounded-xl border border-line px-4 py-3">
            <summary className="cursor-pointer text-sm font-medium text-ink-2 hover:text-ink">Editar las láminas a mano ({laminas.length})</summary>
            <div className="space-y-4 pt-4">
            <div>
              <label className="label" htmlFor="etiqueta">Etiqueta del tema (esquina de cada lámina)</label>
              <input id="etiqueta" className="input" value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} maxLength={60} />
            </div>
            <p className="text-xs text-ink-3">En los títulos, las palabras entre *asteriscos* salen resaltadas.</p>

            {laminas.map((l, i) => {
              const id = (c: string) => `l${i}-${c}`;
              const admiteFoto = conFoto.includes(l.tipo);
              const actual = l.foto.startsWith("stock:") ? l.foto : "";
              return (
                <fieldset key={i} className="card space-y-3 p-4">
                  <legend className="sr-only">Lámina {i + 1}</legend>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mr-auto text-sm font-medium">Lámina {i + 1}</span>
                    <button type="button" className="btn btn-sm btn-quiet" disabled={i === 0} onClick={() => mover(i, -1)}>Subir</button>
                    <button type="button" className="btn btn-sm btn-quiet" disabled={i === laminas.length - 1} onClick={() => mover(i, 1)}>Bajar</button>
                    <button type="button" className="btn btn-sm btn-quiet" disabled={laminas.length === 1} onClick={() => setLaminas((xs) => xs.filter((_, k) => k !== i))}>Quitar</button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="label" htmlFor={id("tipo")}>Tipo de lámina</label>
                      <select id={id("tipo")} className="select" value={l.tipo} onChange={(e) => cambiar(i, { tipo: e.target.value as Lamina["tipo"] })}>
                        {tiposLamina.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="label" htmlFor={id("fondo")}>Fondo</label>
                      <select id={id("fondo")} className="select" value={l.fondo} onChange={(e) => cambiar(i, { fondo: e.target.value as Lamina["fondo"] })}>
                        {fondos.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </div>
                  </div>
                  <p className="text-xs text-ink-3">{AYUDA[l.tipo]}</p>
                  {l.tipo === "diagrama" && (
                    <div>
                      <label className="label" htmlFor={id("forma")}>Forma del diagrama</label>
                      <select id={id("forma")} className="select" value={l.forma} onChange={(e) => cambiar(i, { forma: e.target.value as Lamina["forma"] })}>
                        <option value="ciclo">Ciclo: algo que se repite</option>
                        <option value="flujo">Flujo: pasos en orden</option>
                        <option value="capas">Capas: niveles apilados</option>
                        <option value="sistema">Sistema: cajas y flechas (lo arma Claude con “Corregir lámina”)</option>
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="label" htmlFor={id("titulo")}>Título</label>
                    <textarea id={id("titulo")} className="textarea" rows={2} value={l.titulo} maxLength={180} onChange={(e) => cambiar(i, { titulo: e.target.value })} />
                  </div>
                  <div>
                    <label className="label" htmlFor={id("texto")}>{l.tipo === "comparacion" ? "Títulos de las columnas: “A | B”" : l.tipo === "frase" ? "Llamado" : "Texto de apoyo (opcional)"}</label>
                    <textarea id={id("texto")} className="textarea" rows={2} value={l.texto} maxLength={420} onChange={(e) => cambiar(i, { texto: e.target.value })} />
                  </div>
                  <div>
                    <label className="label" htmlFor={id("puntos")}>{l.tipo === "comparacion" ? "Filas, una por línea: “izquierda | derecha”" : "Puntos, uno por línea (máximo 7)"}</label>
                    <textarea
                      id={id("puntos")}
                      className="textarea"
                      rows={Math.max(3, l.puntos.length + 1)}
                      defaultValue={l.puntos.join("\n")}
                      key={`${i}-${laminas.length}-${l.tipo}`}
                      onChange={(e) => cambiar(i, { puntos: e.target.value.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 7) })}
                    />
                  </div>
                  {admiteFoto && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="label" htmlFor={id("foto")}>Foto</label>
                        <select id={id("foto")} className="select" value={l.foto} onChange={(e) => cambiar(i, { foto: e.target.value })}>
                          <option value="">Sin foto</option>
                          {actual && <option value={actual}>Foto de banco actual</option>}
                          <option value="buscar">Buscar otra en el banco de fotos</option>
                          {fotos.map((f) => <option key={f} value={f}>Marca: {f}</option>)}
                        </select>
                        <label className={`btn mt-2 cursor-pointer ${subiendo === i ? "pointer-events-none opacity-60" : ""}`}>
                          {subiendo === i ? "Subiendo…" : "Subir foto"}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="sr-only"
                            disabled={bloqueado || subiendo !== null}
                            onChange={(e) => {
                              void subirFoto(i, e.target.files?.[0]);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        {errorFoto?.i === i && <p className="mt-1 text-xs text-red-700" role="alert">{errorFoto.texto}</p>}
                        {fotos.includes(l.foto) && <p className="mt-1 text-xs text-ink-3">Se guarda en las fotos de la marca. Pulsa “Guardar cambios” para ver la lámina con ella.</p>}
                      </div>
                      <div>
                        <label className="label" htmlFor={id("busqueda")}>Qué buscar en el banco (en inglés)</label>
                        <input id={id("busqueda")} className="input" value={l.busqueda} maxLength={80} placeholder="team meeting office" onChange={(e) => cambiar(i, { busqueda: e.target.value })} />
                      </div>
                    </div>
                  )}
                </fieldset>
              );
            })}
            <button type="button" className="btn" disabled={laminas.length >= maxLaminas} onClick={() => setLaminas((xs) => [...xs, nueva])}>Agregar lámina</button>
            </div>
          </details>

          <div className="flex flex-wrap items-center gap-4">
            <button className="btn btn-primary">{pending ? "Guardando…" : "Guardar cambios"}</button>
            <FormMessage state={state} />
            {state?.error && /recarga/i.test(state.error) && (
              <button type="button" className="btn btn-sm" onClick={() => window.location.reload()}>Recargar</button>
            )}
          </div>
        </fieldset>
      )}
    </StatefulForm>
  );
}
