import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { marcaDe } from "@/lib/queries";
import { copyDe, revisionAdDe, CTAS_LINKEDIN, CTAS_META, disenoDe, ESTILOS, FORMATOS, formatosPara, getAd, imagenAd, LIMITES, OBJETIVOS, PLATAFORMAS, plataformasDe, variantesDe } from "@/lib/ads";
import { Badge, Esqueleto } from "@/components/ui";
import { Persona } from "@/components/persona";
import { ActionButton, AutoRefresh } from "@/components/client";
import { aprobarAd, asignarAnuncioDe, corregirVarianteDe, eliminarAd, guardarCopyAd, regenerarAd, revisarVarianteDe } from "@/app/actions";
import { CorregirForm, TextosForm } from "./forms";
import { ocupado } from "@/lib/tareas";
import { equipo } from "@/lib/responsables";
import { quienSiHay } from "@/lib/sesion";
import { AvisoTrabajo, LoLleva, ResponsableSelect } from "@/components/responsables";

const ESTADO = { generando: ["Generando", "accent"], borrador: ["Borrador", "warn"], aprobado: ["Aprobado", "ok"], fallido: ["Falló", "bad"] } as const;

async function Contenido({ params, searchParams }: PageProps<"/marcas/[slug]/ads/[id]">) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const b = await marcaDe(slug);
  const ad = b && /^\d+$/.test(id) ? await getAd(Number(id)) : undefined;
  if (!b || !ad || ad.brand_id !== b.id) notFound();
  const variantes = await variantesDe(ad.id);
  const orden = Number(sp.v) || variantes[0]?.orden || 1;
  const v = variantes.find((x) => x.orden === orden) ?? variantes[0];
  const formatos = formatosPara(plataformasDe(ad));
  const [label, tone] = ESTADO[ad.estado];
  const base = `/marcas/${b.slug}/ads`;
  const editable = ad.estado === "borrador" || ad.estado === "fallido";
  const [enCurso, miembros, yo] = await Promise.all([ocupado(`ad:${ad.id}`), equipo(), quienSiHay()]);
  const responsable = ad.responsable_id ? { id: ad.responsable_id, nombre: ad.responsable_nombre ?? "", foto: ad.responsable_foto } : null;

  return (
    <>
      {ad.estado === "generando" ? <AutoRefresh seconds={4} /> : enCurso ? <AutoRefresh seconds={5} /> : null}
      <p className="mb-4 text-sm"><Link href={base} className="text-ink-2 underline underline-offset-4 hover:text-ink">← Todos los anuncios</Link></p>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-serif text-3xl leading-tight tracking-tight">{ad.nombre}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink-2">
            <Badge tone={tone}>{label}</Badge>
            <span>{OBJETIVOS[ad.objetivo]}</span>
            <span>· {plataformasDe(ad).map((p) => PLATAFORMAS[p].split(" (")[0]).join(", ")}</span>
            {ad.creador_nombre && <Persona nombre={ad.creador_nombre} foto={ad.creador_foto} accion="lo pidió" size={18} />}
            {ad.aprobador_nombre && <Persona nombre={ad.aprobador_nombre} foto={ad.aprobador_foto} accion="aprobó" size={18} />}
          </div>
          <div className="mt-3">
            <ResponsableSelect equipo={miembros} asignado={ad.asignado_id} heredado={responsable} action={asignarAnuncioDe.bind(null, b.slug, ad.id)} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2" data-tutorial="anuncio-acciones">
          {ad.estado === "borrador" && <ActionButton action={aprobarAd.bind(null, b.slug, ad.id, true)} className="btn btn-primary">Aprobar</ActionButton>}
          {ad.estado === "aprobado" && <ActionButton action={aprobarAd.bind(null, b.slug, ad.id, false)} className="btn">Regresar a borrador</ActionButton>}
          {variantes.length > 0 && ad.estado !== "generando" && <a href={`/api/ads/${ad.id}/paquete`} download className="btn">Descargar paquete</a>}
        </div>
      </div>

      {ad.estado === "generando" && <p className="mb-6 rounded-xl bg-accent-soft px-4 py-3 text-sm text-accent">Claude está armando las variantes. La página se actualiza sola.</p>}
      {ad.estado !== "generando" && <AvisoTrabajo tarea={enCurso} detalle="Mientras tanto no se pueden cambiar sus textos ni aprobarlo." />}
      {yo?.tipo === "persona" && <LoLleva responsable={responsable} yo={yo.id} heredado={!ad.asignado_id} tomar={asignarAnuncioDe.bind(null, b.slug, ad.id, yo.id)} que="el anuncio" />}
      {ad.error && <p className="mb-6 rounded-xl bg-bad-soft px-4 py-3 text-sm text-bad">{ad.error}</p>}

      {v && (
        <>
          <nav className="mb-5 flex flex-wrap gap-2" aria-label="Variantes">
            {variantes.map((x) => (
              <Link key={x.orden} href={`${base}/${ad.id}?v=${x.orden}`} aria-current={x.orden === v.orden ? "page" : undefined} className={`btn btn-sm ${x.orden === v.orden ? "border-ink bg-ink text-white hover:bg-ink" : ""}`}>
                Variante {x.orden}{x.angulo ? ` · ${x.angulo}` : ""}
                {revisionAdDe(x)?.calificacion ? <span className="ml-1.5 opacity-70">· {revisionAdDe(x)?.calificacion}/10</span> : null}
              </Link>
            ))}
          </nav>
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <div>
              <div className="grid grid-cols-2 gap-3">
                {formatos.map((f) => (
                  <figure key={f} className={f === "horizontal" ? "col-span-2" : ""}>
                    <a href={imagenAd(ad.id, v.orden, f, v.actualizado_en)} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={imagenAd(ad.id, v.orden, f, v.actualizado_en, 720)} alt={FORMATOS[f].nombre} className="w-full rounded-lg border border-line" />
                    </a>
                    <figcaption className="mt-1 text-xs text-ink-3">{FORMATOS[f].nombre}</figcaption>
                  </figure>
                ))}
              </div>
              <p className="mt-3 text-xs text-ink-3">Estilo: {ESTILOS[disenoDe(v).estilo]}</p>
            </div>
            <div className="space-y-8">
              {(() => {
                const rev = revisionAdDe(v);
                return (
                  <div className="card p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="mr-auto text-sm font-medium uppercase tracking-wider text-ink-2">Calidad</h2>
                      {rev && !rev.error && <Badge tone={rev.calificacion >= 8 ? "ok" : rev.calificacion >= 6 ? "warn" : "bad"}>{rev.calificacion} de 10</Badge>}
                      {ad.estado !== "generando" && <ActionButton action={revisarVarianteDe.bind(null, b.slug, ad.id, v.orden)} className="btn btn-sm" pendingLabel="Enviando…">{rev ? "Revisar de nuevo" : "Revisar calidad"}</ActionButton>}
                    </div>
                    {rev?.error ? (
                      <p className="mt-2 text-sm text-bad">No se pudo revisar: {rev.error}</p>
                    ) : rev ? (
                      <>
                        <p className="mt-2 text-sm">{rev.resumen}{rev.corregida ? " Se corrigió sola una vez." : ""}</p>
                        {rev.observaciones.length > 0 && (
                          <ul className="mt-2 space-y-1.5 text-sm">
                            {rev.observaciones.map((o, i) => (
                              <li key={i} className="flex items-start gap-2"><Badge tone={o.gravedad === "grave" ? "bad" : "warn"}>{o.gravedad === "grave" ? "Grave" : "Menor"}</Badge><span>{o.texto}</span></li>
                            ))}
                          </ul>
                        )}
                      </>
                    ) : (
                      <p className="mt-2 text-sm text-ink-2">Sin revisar.</p>
                    )}
                  </div>
                );
              })()}
              {editable && (
                <div className="card p-4">
                  <CorregirForm action={corregirVarianteDe.bind(null, b.slug, ad.id, v.orden)} />
                </div>
              )}
              <div>
                <h2 className="mb-3 text-sm font-medium uppercase tracking-wider text-ink-2">Textos</h2>
                <TextosForm key={`${v.orden}-${v.actualizado_en}-${v.version}`} action={guardarCopyAd.bind(null, b.slug, ad.id, v.orden)} copy={copyDe(v)} version={v.version} limites={LIMITES} ctasMeta={CTAS_META} ctasLinkedin={CTAS_LINKEDIN} />
              </div>
            </div>
          </div>
        </>
      )}

      <div className="mt-12 flex flex-wrap gap-2 border-t border-line pt-5">
        {ad.estado !== "generando" && (
          <ActionButton action={regenerarAd.bind(null, b.slug, ad.id, Math.max(variantes.length, 2))} className="btn" confirm="¿Generar variantes nuevas? Se reemplazan las actuales." pendingLabel="Enviando…">Volver a generar</ActionButton>
        )}
        <ActionButton action={eliminarAd.bind(null, b.slug, ad.id)} className="btn btn-quiet" confirm="¿Eliminar este anuncio con sus imágenes? No se puede deshacer.">Eliminar anuncio</ActionButton>
      </div>
      <details className="mt-6 text-sm text-ink-2">
        <summary className="cursor-pointer hover:text-ink">Lo que se pidió</summary>
        <dl className="mt-2 space-y-1">
          <div><dt className="inline font-medium">Qué se anuncia: </dt><dd className="inline">{ad.brief}</dd></div>
          {ad.audiencia && <div><dt className="inline font-medium">Audiencia: </dt><dd className="inline">{ad.audiencia}</dd></div>}
          {ad.oferta && <div><dt className="inline font-medium">Oferta: </dt><dd className="inline">{ad.oferta}</dd></div>}
          {ad.url && <div><dt className="inline font-medium">Destino: </dt><dd className="inline">{ad.url}</dd></div>}
        </dl>
      </details>
    </>
  );
}

export default function Page(props: PageProps<"/marcas/[slug]/ads/[id]">) {
  return (
    <Suspense fallback={<Esqueleto />}>
      <Contenido {...props} />
    </Suspense>
  );
}
