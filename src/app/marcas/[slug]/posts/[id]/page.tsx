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
import { ActionButton, AutoRefresh, CopyButton } from "@/components/client";
import { miniatura } from "@/components/post-card";
import { cambiarEstado, eliminarPost, publicarAhora, regenerar, revisarCalidad } from "@/app/actions";
import { revisionDe } from "@/lib/revision";
import { conexionDe, puedePublicar } from "@/lib/meta";
import { REDES } from "@/lib/marca";
import { Editor } from "./editor";

async function Contenido({ params }: PageProps<"/marcas/[slug]/posts/[id]">) {
  const { slug, id } = await params;
  const b = await marcaDe(slug);
  const p = b && /^\d+$/.test(id) ? getPost(Number(id)) : undefined;
  if (!b || !p || p.brand_id !== b.id) notFound();
  const e = estadoDe(p);
  const topic = p.topic_id ? get<{ titulo: string; url: string }>("SELECT titulo, url FROM topics WHERE id = ?", p.topic_id) : undefined;
  const pilares = all<{ id: number; nombre: string }>("SELECT id, nombre FROM pillars WHERE brand_id = ? ORDER BY id", b.id);
  const generando = p.estado === "generando";
  const conectada = puedePublicar(conexionDe(b.id), p.red);
  const diseno = disenoDe(p.diseno_json);
  const cred = creditos();
  const rev = revisionDe(p.revision_json);
  const editable = p.estado === "borrador" || p.estado === "fallido";
  const deBanco = [...new Set(diseno.laminas.map((l) => l.foto.match(/^stock:(.+)$/)?.[1]).filter((x): x is string => !!x))].map((f) => cred[f]).filter(Boolean);
  const base = `/marcas/${b.slug}`;

  return (
    <>
      {generando && <AutoRefresh seconds={3} />}
      <p className="mb-4 text-sm"><Link href={`${base}/posts`} className="text-ink-2 underline underline-offset-4 hover:text-ink">← Todos los posts</Link></p>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl leading-tight tracking-tight">{p.titulo || "Sin título"}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-2">
            <RedChip red={p.red} />
            <Badge tone={e.tone}>{e.label}</Badge>
            <span>{IDIOMAS[p.idioma]}</span>
            <span>· {p.fecha ? `${fechaLarga(p.fecha)}${p.hora ? `, ${p.hora}` : ""}` : "sin fecha"}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {p.estado === "borrador" && <ActionButton action={cambiarEstado.bind(null, b.slug, p.id, "aprobado")} className="btn btn-primary">Aprobar</ActionButton>}
          {p.estado === "aprobado" && (
            <>
              {conectada ? (
                <ActionButton action={publicarAhora.bind(null, b.slug, p.id)} className="btn btn-primary" confirm={`¿Publicar este post ahora en ${REDES[p.red]}? Queda público de inmediato.`} pendingLabel="Publicando…">Publicar ahora en {REDES[p.red]}</ActionButton>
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
          {p.estado === "publicado" && <ActionButton action={cambiarEstado.bind(null, b.slug, p.id, "borrador")} className="btn">Regresar a borrador</ActionButton>}
          {p.imagenes > 0 && !generando && <a href={`/api/posts/${p.id}/paquete`} download className="btn">Descargar paquete</a>}
        </div>
      </div>

      {generando && <p className="mb-6 rounded-xl bg-accent-soft px-4 py-3 text-sm text-accent">Claude está redactando este post. La página se actualiza sola; suele tardar menos de un minuto.</p>}
      {p.error && <p className="mb-6 rounded-xl bg-bad-soft px-4 py-3 text-sm text-bad">{p.error}</p>}

      {!generando && p.imagenes > 0 && (
        <section className="card mb-8 p-5" aria-label="Revisión de calidad">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="mr-auto text-sm font-medium uppercase tracking-wider text-ink-2">Revisión de calidad</h2>
            {rev && !rev.error && <Badge tone={rev.calificacion >= 8 ? "ok" : rev.calificacion >= 6 ? "warn" : "bad"}>Calificación {rev.calificacion} de 10</Badge>}
            <ActionButton action={revisarCalidad.bind(null, b.slug, p.id, editable)} className="btn btn-sm" pendingLabel="Revisando…">
              {rev ? "Revisar de nuevo" : "Revisar calidad"}
            </ActionButton>
          </div>
          {!rev ? (
            <p className="mt-2 text-sm text-ink-2">Sin revisar. Claude mira las imágenes finales y señala texto cortado, erratas, fotos que no van con el tema y problemas con el logo.{editable ? " En un borrador corrige lo que tiene arreglo automático." : ""}</p>
          ) : rev.error ? (
            <p className="mt-2 text-sm text-bad">No se pudo revisar: {rev.error}</p>
          ) : (
            <>
              <p className="mt-2 text-sm">{rev.resumen}{rev.corregidas > 0 ? ` Se corrigieron solas ${rev.corregidas} lámina(s).` : ""}</p>
              {rev.observaciones.length > 0 && (
                <ul className="mt-3 space-y-1.5 text-sm">
                  {rev.observaciones.map((o, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Badge tone={o.gravedad === "grave" ? "bad" : "warn"}>{o.gravedad === "grave" ? "Grave" : "Menor"}</Badge>
                      <span><span className="text-ink-2">{o.lamina ? `Lámina ${o.lamina}: ` : "Texto del post: "}</span>{o.texto}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      )}

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <div>
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wider text-ink-2">Vista previa {p.imagenes > 1 ? `(${p.imagenes} láminas)` : ""}</h2>
          {p.imagenes === 0 ? (
            <p className="rounded-xl border border-dashed border-line-strong px-5 py-10 text-center text-sm text-ink-2">{generando ? "La imagen aparece al terminar." : "Sin imagen todavía. Guarda los cambios para generarla."}</p>
          ) : (
            <div className="space-y-3">
              {Array.from({ length: p.imagenes }, (_, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={miniatura(p, i + 1)} alt={`Lámina ${i + 1} del post`} className="w-full rounded-xl border border-line" />
              ))}
            </div>
          )}
          <dl className="mt-6 space-y-1 text-xs text-ink-2">
            <div><dt className="inline">Creado por: </dt><dd className="inline">{p.creado_por || "—"}</dd></div>
            {p.aprobado_por && <div><dt className="inline">Aprobado por: </dt><dd className="inline">{p.aprobado_por}</dd></div>}
            {p.publicado_en && <div><dt className="inline">Publicado: </dt><dd className="inline">{p.publicado_en}{p.publicado_por ? ` por ${p.publicado_por}` : ""}</dd></div>}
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
            post={{ id: p.id, titulo: p.titulo, copy: p.copy, tipo: p.tipo, pillar_id: p.pillar_id, fecha: p.fecha, hora: p.hora }}
            diseno={diseno}
            tipos={Object.entries(TIPOS)}
            tiposLamina={Object.entries(TIPOS_LAMINA)}
            fondos={Object.entries(FONDOS)}
            conFoto={CON_FOTO}
            maxLaminas={MAX_LAMINAS}
            pilares={pilares}
            fotos={archivosDe(b.slug, "fotos")}
            bloqueado={generando}
          />
          <div className="mt-10 flex flex-wrap gap-2 border-t border-line pt-5">
            <CopyButton text={p.copy} label="Copiar texto" />
            {p.topic_id && !generando && (
              <ActionButton action={regenerar.bind(null, b.slug, p.id)} className="btn" confirm="¿Volver a generar este post con Claude? Se pierde el texto actual." pendingLabel="Generando…">Volver a generar con Claude</ActionButton>
            )}
            <ActionButton action={eliminarPost.bind(null, b.slug, p.id)} className="btn btn-quiet" confirm="¿Eliminar este post? No se puede deshacer.">Eliminar post</ActionButton>
          </div>
        </div>
      </div>
    </>
  );
}

export default function Page(props: PageProps<"/marcas/[slug]/posts/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-ink-3">Cargando…</p>}>
      <Contenido {...props} />
    </Suspense>
  );
}
