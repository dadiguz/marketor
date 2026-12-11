import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { marcaDe } from "@/lib/queries";
import { estadoDe, getPost } from "@/lib/posts";
import { all, get } from "@/lib/db";
import { archivosDe, IDIOMAS, TIPOS } from "@/lib/marca";
import { CON_FOTO, disenoDe, FONDOS, MAX_LAMINAS, TIPOS_LAMINA } from "@/lib/plantillas";
import { creditos } from "@/lib/stock";
import { fechaLarga } from "@/lib/fechas";
import { Badge, RedChip } from "@/components/ui";
import { Persona } from "@/components/persona";
import { ActionButton, CopyButton, Visor } from "@/components/client";
import { AvisoNoSale, miniatura } from "@/components/post-card";
import {
  actualizarResultados, aplicarPropuesta, reintentarTrabajo, asignarPostDe, borrarDeRed, cambiarEstado, meterGol, corregirLaminaDe, descartarPropuestaDe, eliminarPost, publicarAhora, regenerar, revisarCalidad,
} from "@/app/actions";
import { AREAS, cambiosDe, PRIORIDADES, revisionDe } from "@/lib/revision";
import { avisoDePost, conexionesDe, conGestion, cuentaPara, publicable } from "@/lib/cuentas";
import { PublicarAhora } from "@/components/publicar";
import { BorrarDeRed } from "@/components/borrar-de-red";
import { TarjetaResultados } from "@/components/resultados";
import { leible, resultadoDe } from "@/lib/resultados";
import { REDES } from "@/lib/marca";
import { Editor } from "./editor";
import { ocupado } from "@/lib/tareas";
import { trabajoDePost } from "@/lib/trabajo";
import { ZonaTrabajo } from "@/components/construyendo";
import { EsqueletoPost } from "@/components/skeleton";
import { equipo } from "@/lib/responsables";
import { quienSiHay } from "@/lib/sesion";
import { AvisoTrabajo, LoLleva, ResponsableSelect } from "@/components/responsables";

async function Contenido({ params }: PageProps<"/marcas/[slug]/posts/[id]">) {
  const { slug, id } = await params;
  const b = await marcaDe(slug);
  const p = b && /^\d+$/.test(id) ? await getPost(Number(id)) : undefined;
  if (!b || !p || p.brand_id !== b.id) notFound();
  const e = estadoDe(p);
  const topic = p.topic_id ? await get<{ titulo: string; url: string }>("SELECT titulo, url FROM topics WHERE id = ?", p.topic_id) : undefined;
  const pilares = await all<{ id: number; nombre: string }>("SELECT id, nombre FROM pillars WHERE brand_id = ? ORDER BY id", b.id);
  const generando = p.estado === "generando";
  const [enCurso, trabajo] = await Promise.all([ocupado(`post:${p.id}`), trabajoDePost(p.id)]);
  const [miembros, yo] = await Promise.all([equipo(), quienSiHay()]);
  const responsable = p.responsable_id ? { id: p.responsable_id, nombre: p.responsable_nombre ?? "", foto: p.responsable_foto } : null;
  const conexiones = await conexionesDe(b.id);
  const conectada = publicable(conexiones, p.red);
  const aviso = avisoDePost(p, conexiones, b);
  const diseno = disenoDe(p.diseno_json);
  const cred = creditos();
  const rev = revisionDe(p.revision_json);
  const editable = p.estado === "borrador" || p.estado === "fallido";
  const propuestas = rev?.propuestas ?? [];
  const pendientes = propuestas.filter((x) => x.estado === "pendiente");
  const deBanco = [...new Set(diseno.laminas.map((l) => l.foto.match(/^stock:(.+)$/)?.[1]).filter((x): x is string => !!x))].map((f) => cred[f]).filter(Boolean);
  const base = `/marcas/${b.slug}`;
  const conResultados = leible(p);
  const resultado = conResultados ? await resultadoDe(p.id) : null;
  const cuenta = cuentaPara(conexiones, p.red);
  const borrable = p.estado === "publicado" && conGestion(p.red) && !!(p.externo_id || p.enlace) && !!cuenta;

  return (
    // Mientras Claude trabaja en el post, la página queda detrás de un modal con el avance (y se refresca al terminar).
    <ZonaTrabajo postId={p.id} inicial={trabajo} volver={`${base}/posts`} reintentar={reintentarTrabajo.bind(null, b.slug, p.id)}>
      <p className="mb-4 text-sm"><Link href={`${base}/posts`} className="text-ink-2 underline underline-offset-4 hover:text-ink">← Todos los posts</Link></p>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl leading-tight tracking-tight">{p.titulo || "Sin título"}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-2">
            <RedChip red={p.red} />
            <Badge tone={e.tone}>{e.label}</Badge>
            {p.gol ? <Badge tone="accent">Mete gol</Badge> : null}
            <span>{IDIOMAS[p.idioma]}</span>
            <span>· {p.fecha ? `${fechaLarga(p.fecha)}${p.hora ? `, ${p.hora}` : ""}` : "sin fecha"}</span>
          </div>
          <div className="mt-3" data-tutorial="post-responsable-ajuste">
            <ResponsableSelect equipo={miembros} asignado={p.asignado_id} action={asignarPostDe.bind(null, b.slug, p.id)} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2" data-tutorial="post-acciones">
          {p.estado === "borrador" && <ActionButton action={cambiarEstado.bind(null, b.slug, p.id, "aprobado")} className="btn btn-primary">Aprobar</ActionButton>}
          {p.estado === "aprobado" && (
            <>
              {conectada ? (
                <PublicarAhora
                  id={p.id}
                  action={publicarAhora.bind(null, b.slug, p.id)}
                  red={REDES[p.red]}
                  cuenta={cuentaPara(conexiones, p.red)}
                  titulo={p.titulo}
                  agendado={p.fecha ? `${fechaLarga(p.fecha)}${p.hora ? `, ${p.hora}` : ""}` : null}
                  lleva={yo?.tipo === "persona" && responsable && responsable.id !== yo.id ? responsable.nombre : null}
                  label={`Publicar ahora en ${REDES[p.red]}`}
                />
              ) : null}
              <ActionButton action={cambiarEstado.bind(null, b.slug, p.id, "publicado")} className={conectada ? "btn" : "btn btn-primary"}>Marcar publicado</ActionButton>
              <ActionButton action={cambiarEstado.bind(null, b.slug, p.id, "borrador")} className="btn">Regresar a borrador</ActionButton>
            </>
          )}
          {p.estado === "fallido" && p.imagenes > 0 && p.copy.trim() && (
            <>
              <ActionButton action={cambiarEstado.bind(null, b.slug, p.id, "aprobado")} className="btn btn-primary">Aprobar de nuevo</ActionButton>
              <ActionButton action={cambiarEstado.bind(null, b.slug, p.id, "borrador")} className="btn">Regresar a borrador</ActionButton>
            </>
          )}
          {p.estado === "publicado" && p.enlace && <a href={p.enlace} target="_blank" rel="noreferrer noopener" className="btn btn-primary">Ver publicación</a>}
          {borrable && <BorrarDeRed id={p.id} action={borrarDeRed.bind(null, b.slug, p.id)} red={REDES[p.red]} cuenta={cuenta} titulo={p.titulo} />}
          {p.estado === "publicado" && <ActionButton action={cambiarEstado.bind(null, b.slug, p.id, "borrador")} className="btn">Regresar a borrador</ActionButton>}
          {p.imagenes > 0 && !generando && <a href={`/api/posts/${p.id}/paquete`} download className="btn">Descargar paquete</a>}
        </div>
      </div>

      {p.propuesta_id && (
        <p className="mb-6 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
          Este post es parte de una semana propuesta y todavía no está en el calendario. <Link href={`${base}/calendario/propuesta`} className="font-medium underline underline-offset-4">Volver a la propuesta</Link>
        </p>
      )}
      {generando && <p className="mb-6 rounded-xl bg-accent-soft px-4 py-3 text-sm text-accent">Claude está redactando este post. La página se actualiza sola; suele tardar menos de un minuto.</p>}
      <AvisoTrabajo tarea={enCurso} detalle="Mientras tanto no se puede editar." />
      {yo?.tipo === "persona" && <LoLleva responsable={responsable} yo={yo.id} tomar={asignarPostDe.bind(null, b.slug, p.id, yo.id)} que="el post" />}
      <AvisoNoSale aviso={aviso} className="mb-6" grande />
      {p.error && <p className="mb-6 rounded-xl bg-bad-soft px-4 py-3 text-sm text-bad">{p.error}</p>}

      {conResultados && (
        <TarjetaResultados
          resultado={resultado}
          red={REDES[p.red]}
          clave={p.red}
          actualizar={actualizarResultados.bind(null, b.slug, p.id, "siempre")}
          alAbrir={actualizarResultados.bind(null, b.slug, p.id, "si_vieja")}
        />
      )}

      {!generando && p.imagenes > 0 && (
        <section className="card mb-8 p-5" aria-label="Revisión de calidad" data-tutorial="revision-calidad">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="mr-auto text-sm font-medium uppercase tracking-wider text-ink-2">Revisión de calidad</h2>
            {rev && !rev.error && <Badge tone={rev.calificacion >= 8 ? "ok" : rev.calificacion >= 6 ? "warn" : "bad"}>Calificación {rev.calificacion} de 10</Badge>}
            <ActionButton action={revisarCalidad.bind(null, b.slug, p.id, false)} className="btn btn-sm" pendingLabel="Revisando…">
              {rev ? "Revisar de nuevo" : "Revisar calidad"}
            </ActionButton>
          </div>
          {!rev ? (
            <p className="mt-2 text-sm text-ink-2">Sin revisar. Claude mira las imágenes finales, califica el post y propone cambios de diseño, texto y fotos que puedes aplicar con un botón.</p>
          ) : rev.error ? (
            <p className="mt-2 text-sm text-bad">No se pudo revisar: {rev.error}</p>
          ) : (
            <>
              <p className="mt-2 text-sm">{rev.resumen}{rev.corregidas > 0 ? ` Al generarlo se aplicaron solas ${rev.corregidas} corrección(es).` : ""}</p>
              {rev.desactualizada && <p className="mt-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">La calificación es de antes de aplicar cambios; Claude lo está revisando de nuevo y se actualiza sola.</p>}
              {rev.observaciones.length > 0 && !rev.desactualizada && (
                <details className="mt-3 text-sm" open={propuestas.length === 0}>
                <summary className="cursor-pointer text-ink-2 hover:text-ink">Ver {rev.observaciones.length} observación{rev.observaciones.length === 1 ? "" : "es"}</summary>
                <ul className="mt-2 space-y-1.5">
                  {rev.observaciones.map((o, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Badge tone={o.gravedad === "grave" ? "bad" : "warn"}>{o.gravedad === "grave" ? "Grave" : "Menor"}</Badge>
                      <span><span className="text-ink-2">{o.lamina ? `Lámina ${o.lamina}: ` : "Texto del post: "}</span>{o.texto}</span>
                    </li>
                  ))}
                </ul>
                </details>
              )}
              {propuestas.length > 0 && (
                <div className="mt-5 border-t border-line pt-4" data-tutorial="propuestas">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="mr-auto text-sm font-medium">Cambios que propone Claude ({pendientes.length} pendiente{pendientes.length === 1 ? "" : "s"})</h3>
                    {editable && pendientes.length > 1 && (
                      <ActionButton action={aplicarPropuesta.bind(null, b.slug, p.id, "todas")} className="btn btn-sm btn-primary" confirm={`¿Aplicar las ${pendientes.length} propuestas pendientes? La imagen se vuelve a generar.`} pendingLabel="Aplicando…">Aplicar todas</ActionButton>
                    )}
                  </div>
                  {!editable && pendientes.length > 0 && <p className="mt-2 text-sm text-ink-2">Para aplicar cambios, regresa el post a borrador.</p>}
                  <ol className="mt-3 space-y-3">
                    {propuestas.map((x, i) => {
                      const donde = x.accion === "texto_post" ? "Texto del post" : x.accion === "agregar_lamina" ? (x.lamina ? `Lámina nueva después de la ${x.lamina}` : "Lámina nueva al inicio") : `Lámina ${x.lamina}`;
                      const conImagen = x.estado === "pendiente" && (x.accion === "cambiar_lamina" || x.accion === "quitar_lamina") && x.lamina <= p.imagenes;
                      return (
                        <li key={x.id} className={`rounded-xl border border-line p-4 ${x.estado === "pendiente" ? "" : "opacity-60"}`} aria-label={`Propuesta ${i + 1}`}>
                          <div className="flex flex-wrap items-start gap-4">
                            {conImagen && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={miniatura(p, x.lamina, 160)} alt={`Lámina ${x.lamina}`} className="w-16 shrink-0 rounded-md border border-line" loading="lazy" />
                            )}
                            <div className="min-w-0 flex-1 basis-72">
                              <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-medium text-ink-2">Propuesta {i + 1}</span>
                                <Badge tone="accent">{AREAS[x.area]}</Badge>
                                <Badge tone={x.prioridad === "necesaria" ? "bad" : x.prioridad === "recomendada" ? "warn" : "neutral"}>{PRIORIDADES[x.prioridad]}</Badge>
                                <span className="text-ink-2">{donde}</span>
                                {x.estado === "aplicada" && <Badge tone="ok">Aplicada</Badge>}
                                {x.estado === "descartada" && <Badge>Descartada</Badge>}
                              </div>
                              <p className="text-sm font-medium">{x.cambio}</p>
                              <p className="mt-0.5 text-sm text-ink-2">{x.motivo}</p>
                              {x.estado === "pendiente" && (
                                <dl className="mt-3 space-y-2 text-sm">
                                  {cambiosDe(x, diseno, p.copy).map((c) => (
                                    <div key={c.campo} className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                                      <dt className="text-xs font-medium uppercase tracking-wider text-ink-3 sm:col-span-2">{c.campo}</dt>
                                      {c.antes && <dd className="whitespace-pre-wrap rounded-lg bg-[#f1efe8] px-3 py-2 text-ink-2"><span className="mb-0.5 block text-xs text-ink-3">Antes</span>{c.antes}</dd>}
                                      <dd className={`whitespace-pre-wrap rounded-lg bg-ok-soft px-3 py-2 ${c.antes ? "" : "sm:col-span-2"}`}><span className="mb-0.5 block text-xs text-ok">Después</span>{c.despues}</dd>
                                    </div>
                                  ))}
                                </dl>
                              )}
                            </div>
                            {x.estado === "pendiente" && (
                              <div className="flex shrink-0 gap-2">
                                {editable && <ActionButton action={aplicarPropuesta.bind(null, b.slug, p.id, x.id)} className="btn btn-sm btn-primary" pendingLabel="Aplicando…">Aplicar</ActionButton>}
                                <ActionButton action={descartarPropuestaDe.bind(null, b.slug, p.id, x.id)} className="btn btn-sm">Descartar</ActionButton>
                              </div>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
            </>
          )}
        </section>
      )}

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <div className="lg:sticky lg:top-6 lg:self-start" data-tutorial="vista-previa">
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wider text-ink-2">Vista previa {p.imagenes > 1 ? `(${p.imagenes} láminas)` : ""}</h2>
          {p.imagenes === 0 ? (
            <p className="rounded-xl border border-dashed border-line-strong px-5 py-10 text-center text-sm text-ink-2">{generando ? "La imagen aparece al terminar." : "Sin imagen todavía. Guarda los cambios para generarla."}</p>
          ) : (
            <Visor
              imagenes={Array.from({ length: p.imagenes }, (_, i) => miniatura(p, i + 1, 720))}
              corregir={editable && !generando ? Array.from({ length: p.imagenes }, (_, i) => corregirLaminaDe.bind(null, b.slug, p.id, i + 1)) : undefined}
            />
          )}
          <dl className="mt-6 space-y-1 text-xs text-ink-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pb-2 text-sm">
              {p.creador_nombre ? <Persona nombre={p.creador_nombre} foto={p.creador_foto} tipo={p.creador_tipo ?? undefined} accion={p.topic_id ? "lo pidió" : "lo creó"} /> : <span>{p.creado_por || "—"}</span>}
              {p.aprobador_nombre ? <Persona nombre={p.aprobador_nombre} foto={p.aprobador_foto} tipo={p.aprobador_tipo ?? undefined} accion={`aprobó${p.aprobado_en ? ` · ${p.aprobado_en.slice(0, 16)}` : ""}`} /> : p.aprobado_por ? <span>Aprobó {p.aprobado_por}</span> : null}
              {p.publicador_nombre ? <Persona nombre={p.publicador_nombre} foto={p.publicador_foto} tipo={p.publicador_tipo ?? undefined} accion={`publicó${p.publicado_en ? ` · ${p.publicado_en.slice(0, 16)}` : ""}`} /> : p.publicado_en ? <span>Publicado {p.publicado_en}{p.publicado_por ? ` por ${p.publicado_por}` : ""}</span> : null}
            </div>
            {deBanco.length > 0 && (
              <div>
                <dt className="inline">Fotos de banco libre: </dt>
                <dd className="inline">
                  {deBanco.map((c, i) => (
                    <span key={`${c.url}-${i}`}>{i > 0 && ", "}<a href={c.url || undefined} target="_blank" rel="noreferrer noopener" className="underline underline-offset-4">{c.autor}</a></span>
                  ))}
                </dd>
              </div>
            )}
            {topic && (
              <div>
                <dt className="inline">Topic: </dt>
                <dd className="inline">
                  {topic.titulo}
                  {topic.url && <> · <a href={topic.url} target="_blank" rel="noreferrer noopener" className="text-accent underline underline-offset-4">ver fuente</a></>}
                </dd>
              </div>
            )}
          </dl>
        </div>

        <div>
          <Editor
            slug={b.slug}
            post={{ id: p.id, titulo: p.titulo, copy: p.copy, tipo: p.tipo, pillar_id: p.pillar_id, fecha: p.fecha, hora: p.hora, version: p.version }}
            diseno={diseno}
            tipos={Object.entries(TIPOS)}
            tiposLamina={Object.entries(TIPOS_LAMINA)}
            fondos={Object.entries(FONDOS)}
            conFoto={CON_FOTO}
            maxLaminas={MAX_LAMINAS}
            pilares={pilares}
            fotos={archivosDe(b.slug, "fotos")}
            bloqueado={generando || !!enCurso}
          />
          <div className="mt-10 flex flex-wrap gap-2 border-t border-line pt-5" data-tutorial="post-herramientas">
            <CopyButton text={p.copy} label="Copiar texto" />
            {editable && !generando && p.copy.trim() && (
              <ActionButton tutorial="meter-gol" action={meterGol.bind(null, b.slug, p.id, !p.gol)} className="btn" pendingLabel="Enviando…" confirm={p.gol ? `¿Quitar del texto la mención a ${b.nombre}?` : `¿Reescribir el texto para que cierre con “En ${b.nombre}…”? Solo cambia el texto del post, no las láminas.`}>
                {p.gol ? "Quitar el gol" : `Meter gol (mencionar a ${b.nombre})`}
              </ActionButton>
            )}
            {p.topic_id && !generando && (
              <ActionButton action={regenerar.bind(null, b.slug, p.id)} className="btn" confirm="¿Volver a generar este post con Claude? Se pierde el texto actual." pendingLabel="Generando…">Volver a generar con Claude</ActionButton>
            )}
            <ActionButton action={eliminarPost.bind(null, b.slug, p.id)} className="btn btn-quiet" confirm="¿Eliminar este post? No se puede deshacer.">Eliminar post</ActionButton>
          </div>
        </div>
      </div>
    </ZonaTrabajo>
  );
}

export default function Page(props: PageProps<"/marcas/[slug]/posts/[id]">) {
  return (
    <Suspense fallback={<EsqueletoPost />}>
      <Contenido {...props} />
    </Suspense>
  );
}
