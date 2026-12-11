import { EsqueletoPropuesta } from "@/components/skeleton";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { marcaDe } from "@/lib/queries";
import { estadoDe } from "@/lib/posts";
import { postsDePropuesta, propuestaAbierta } from "@/lib/propuestas";
import { revisionDe } from "@/lib/revision";
import { fechaLarga, sumar } from "@/lib/fechas";
import { PageTitle, Empty, Badge, RedChip } from "@/components/ui";
import { Persona } from "@/components/persona";
import { ActionButton, AutoRefresh, Visor } from "@/components/client";
import { miniatura } from "@/components/post-card";
import { aceptarSemana, asignarSemanaDe, corregirLaminaDe, descartarSemana, quitarDeSemana, revisarCalidad } from "@/app/actions";
import { Pestanas } from "../pestanas";
import { ocupado } from "@/lib/tareas";
import { equipo } from "@/lib/responsables";
import { quienSiHay } from "@/lib/sesion";
import { Avatar } from "@/components/persona";
import { AvisoTrabajo, LoLleva, ResponsableSelect } from "@/components/responsables";

async function Contenido({ params }: PageProps<"/marcas/[slug]/calendario/propuesta">) {
  const { slug } = await params;
  const b = await marcaDe(slug);
  if (!b) notFound();
  const base = `/marcas/${b.slug}`;
  const pr = await propuestaAbierta(b.id);
  if (!pr) {
    return (
      <>
        <PageTitle info="Aquí se revisa la semana que propone Claude antes de que entre al calendario.">Propuesta de semana</PageTitle>
        <Pestanas base={base} propuesta={null} actual="propuesta" />
        <Empty>
          No hay una propuesta abierta. Ve a <Link href={`${base}/calendario`} className="text-accent underline underline-offset-4">Calendario</Link>, elige una semana y pulsa “Proponer semana”.
        </Empty>
      </>
    );
  }
  const posts = await postsDePropuesta(pr.id);
  const generando = posts.filter((p) => p.estado === "generando").length;
  // Mientras Claude busca temas todavía no hay posts: la propuesta está en camino.
  const trabajo = await ocupado(`proponer:${b.id}`);
  const armando = !!trabajo;
  const [miembros, yo] = await Promise.all([equipo(), quienSiHay()]);
  const responsable = pr.responsable_id ? { id: pr.responsable_id, nombre: pr.responsable_nombre ?? "", foto: pr.responsable_foto } : null;
  const listos = posts.filter((p) => p.estado !== "generando" && p.estado !== "fallido" && p.imagenes > 0);
  const dias = Array.from({ length: 7 }, (_, i) => sumar(pr.semana, i)).filter((f) => posts.some((p) => p.fecha === f));

  return (
    <>
      {(generando > 0 || armando) && <AutoRefresh seconds={4} />}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle sub={<>Así quedaría la semana; nada entra al calendario hasta que la aceptes.{pr.creador_nombre ? <> · <Persona nombre={pr.creador_nombre} foto={pr.creador_foto} tipo={pr.creador_tipo ?? undefined} accion="la pidió" size={18} /></> : null}</>}>
          Semana del {fechaLarga(pr.semana).toLowerCase()} al {fechaLarga(sumar(pr.semana, 6)).toLowerCase()}
        </PageTitle>
        <div className="flex flex-wrap gap-2" data-tutorial="propuesta-acciones">
          <ActionButton action={aceptarSemana.bind(null, b.slug)} className="btn btn-primary" confirm={`¿Aceptar la propuesta? ${listos.length} post(s) entran al calendario en sus días.`} pendingLabel="Calendarizando…">
            Aceptar y calendarizar ({listos.length})
          </ActionButton>
          <ActionButton action={descartarSemana.bind(null, b.slug)} className="btn" confirm="¿Descartar toda la propuesta? Se borran sus posts y sus temas vuelven a quedar disponibles.">Descartar propuesta</ActionButton>
        </div>
      </div>
      <Pestanas base={base} propuesta={posts.length} actual="propuesta" />
      <div className="mb-5">
        <ResponsableSelect equipo={miembros} asignado={pr.asignado_id ?? null} action={asignarSemanaDe.bind(null, b.slug)} label="Responsable de la semana" />
      </div>
      {yo?.tipo === "persona" && <LoLleva responsable={responsable} yo={yo.id} tomar={asignarSemanaDe.bind(null, b.slug, yo.id)} que="la semana" />}

      {trabajo ? (
        <AvisoTrabajo tarea={trabajo} detalle={`${posts.length === 0 ? "Está eligiendo los temas de la semana." : generando ? `Faltan ${generando} post(s) por generar.` : ""} La página se actualiza sola; puedes ir a otra pantalla y volver.`} />
      ) : generando > 0 ? (
        <p className="mb-6 rounded-xl bg-accent-soft px-4 py-3 text-sm text-accent">Claude está generando {generando} post(s). La página se actualiza sola; puedes ir a otra pantalla y volver.</p>
      ) : null}
      {!armando && posts.length === 0 && <Empty>La propuesta quedó vacía. Descártala y vuelve a pedirla.</Empty>}

      <div className="space-y-8">
        {dias.map((f) => (
          <section key={f} aria-label={fechaLarga(f)}>
            <h2 className="mb-3 border-b border-line pb-2 font-serif text-xl">{fechaLarga(f)}</h2>
            <div className="space-y-3">
              {posts.filter((p) => p.fecha === f).map((p) => {
                const e = estadoDe(p);
                const rev = revisionDe(p.revision_json);
                const pendientes = rev?.propuestas?.filter((x) => x.estado === "pendiente").length ?? 0;
                const listo = p.estado !== "generando" && p.imagenes > 0;
                const editable = p.estado === "borrador";
                return (
                  <article key={p.id} className="card p-4" aria-label={`${p.titulo}`}>
                    <div className="flex flex-wrap items-start gap-4">
                      <div className="h-[100px] w-20 shrink-0 overflow-hidden rounded-lg border border-line bg-[#f1efe8]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {p.imagenes > 0 && <img src={miniatura(p, 1, 240)} alt="" className="h-full w-full object-cover" loading="lazy" />}
                      </div>
                      <div className="min-w-0 flex-1 basis-64">
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          <RedChip red={p.red} />
                          {p.estado !== "borrador" && <Badge tone={e.tone}>{e.label}</Badge>}
                          {rev && !rev.error && <Badge tone={rev.calificacion >= 8 ? "ok" : rev.calificacion >= 6 ? "warn" : "bad"}>Calidad {rev.calificacion}/10</Badge>}
                          <span className="text-xs text-ink-2">{p.hora}{p.imagenes > 1 ? ` · ${p.imagenes} láminas` : ""}</span>
                          {p.responsable_nombre && <span title={`Lo lleva ${p.responsable_nombre}`} className="inline-flex"><Avatar nombre={p.responsable_nombre} foto={p.responsable_foto} size={18} /></span>}
                        </div>
                        <p className="font-medium">{p.titulo || "Sin título"}</p>
                        {p.error ? <p className="mt-1 text-sm text-bad">{p.error}</p> : <p className="mt-1 line-clamp-2 text-sm text-ink-2">{p.copy}</p>}
                        {rev && !rev.error && <p className="mt-1.5 text-xs text-ink-2">{rev.resumen}{pendientes ? ` Claude propone ${pendientes} cambio(s): ábrelo para aplicarlos.` : ""}</p>}
                      </div>
                      {p.estado !== "generando" && (
                        <div className="flex flex-wrap items-center gap-2">
                          {listo && <ActionButton action={revisarCalidad.bind(null, b.slug, p.id, false)} className="btn btn-sm" pendingLabel="Enviando…">{rev ? "Revisar de nuevo" : "Revisar calidad"}</ActionButton>}
                          <Link href={`${base}/posts/${p.id}`} className="btn btn-sm">Abrir post</Link>
                          <ActionButton action={quitarDeSemana.bind(null, b.slug, p.id)} className="btn btn-sm btn-quiet" confirm="¿Quitar este post de la propuesta? Se borra y su tema vuelve a quedar disponible.">Quitar</ActionButton>
                        </div>
                      )}
                    </div>
                    {listo && (
                      <details className="mt-3 border-t border-line pt-3">
                        <summary className="cursor-pointer text-sm text-ink-2 hover:text-ink">Ver láminas, texto y corregir</summary>
                        <div className="mt-4 grid gap-6 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
                          <Visor
                            imagenes={Array.from({ length: p.imagenes }, (_, i) => miniatura(p, i + 1, 720))}
                            corregir={editable ? Array.from({ length: p.imagenes }, (_, i) => corregirLaminaDe.bind(null, b.slug, p.id, i + 1)) : undefined}
                          />
                          <div>
                            <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-ink-3">Texto del post</h3>
                            <p className="whitespace-pre-wrap text-sm">{p.copy}</p>
                          </div>
                        </div>
                      </details>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

export default function Page(props: PageProps<"/marcas/[slug]/calendario/propuesta">) {
  return (
    <Suspense fallback={<EsqueletoPropuesta />}>
      <Contenido {...props} />
    </Suspense>
  );
}
