import { EsqueletoResultados } from "@/components/skeleton";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { marcaDe } from "@/lib/queries";
import { resumenMarca } from "@/lib/resultados";
import { cifra } from "@/lib/lectura";
import { PageTitle, Section, Empty, RedChip } from "@/components/ui";
import { miniatura } from "@/components/post-card";

const COLUMNAS = [
  ["interacciones", "Interacciones"],
  ["reacciones", "Reacciones"],
  ["comentarios", "Comentarios"],
  ["compartidos", "Compartidos"],
  ["alcance", "Alcance"],
] as const;

async function Contenido({ params }: PageProps<"/marcas/[slug]/resultados">) {
  const { slug } = await params;
  const b = await marcaDe(slug);
  if (!b) notFound();
  const { posts, totales, dias } = await resumenMarca(b.id);
  const base = `/marcas/${b.slug}`;
  const sinLeer = posts.filter((p) => !p.resultado?.leido_en).length;

  return (
    <>
      <PageTitle info="Las cifras se leen en cada red al abrir el post (si la lectura tiene más de una hora) y, solas, cada 6 horas para lo publicado en los últimos 30 días.">
        Resultados de {b.nombre}
      </PageTitle>
      {posts.length === 0 ? (
        <Empty>No hay posts publicados desde Marketor en los últimos {dias} días.</Empty>
      ) : (
        <>
          <Section title={`Totales por red · últimos ${dias} días`}>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {totales.map((t) => (
                <div key={t.red} className="card p-4" data-total-red={t.red}>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <RedChip red={t.red} />
                    <span className="text-xs text-ink-2">{t.posts} publicado{t.posts === 1 ? "" : "s"}{t.leidos < t.posts ? ` · ${t.leidos} con cifras` : ""}</span>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                    {COLUMNAS.map(([k, label]) => (
                      <div key={k} className={k === "interacciones" ? "col-span-2" : ""}>
                        <dt className="text-xs text-ink-2">{label}</dt>
                        <dd className={`tabular-nums ${k === "interacciones" ? "font-serif text-2xl" : "font-medium"}`}>{cifra(t[k])}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          </Section>

          <Section title={`Publicados por interacción (${posts.length})`} info={sinLeer ? `${sinLeer} todavía sin cifras: se leen al abrirlos o en la siguiente vuelta del agendador.` : undefined}>
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[44rem] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-ink-2">
                    <th className="px-4 py-2.5 font-medium">Post</th>
                    {COLUMNAS.map(([k, label]) => <th key={k} className="px-3 py-2.5 text-right font-medium">{label}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {posts.map((p) => (
                    <tr key={p.id} data-resumen-post={p.id}>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-3">
                          <Link href={`${base}/posts/${p.id}`} className="block h-12 w-10 shrink-0 overflow-hidden rounded-md border border-line bg-[#f1efe8]" aria-hidden tabIndex={-1}>
                            {p.imagenes > 0 && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={miniatura(p, 1, 160)} alt="" className="h-full w-full object-cover" loading="lazy" />
                            )}
                          </Link>
                          <div className="min-w-0">
                            <Link href={`${base}/posts/${p.id}`} className="line-clamp-1 font-medium hover:underline">{p.titulo || "Sin título"}</Link>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-2">
                              <RedChip red={p.red} />
                              <span>{p.publicado_en?.slice(0, 10)}</span>
                              {p.resultado?.error && <span className="text-bad" title={p.resultado.error}>No se pudo leer</span>}
                              {!p.resultado?.leido_en && !p.resultado?.error && <span>Sin leer</span>}
                              {p.resultado?.avisos[0] &&
                                (/read_insights|instagram_manage_insights/.test(p.resultado.avisos[0]) ? (
                                  <Link href="/cuentas" className="text-warn underline underline-offset-4" title={p.resultado.avisos[0]}>Falta el permiso de estadísticas: reconecta la cuenta</Link>
                                ) : (
                                  <span className="text-warn">{p.resultado.avisos[0]}</span>
                                ))}
                            </div>
                          </div>
                        </div>
                      </td>
                      {COLUMNAS.map(([k]) => (
                        <td key={k} className={`px-3 py-2.5 text-right tabular-nums ${k === "interacciones" ? "font-medium" : "text-ink-2"}`}>{cifra(p.resultado?.[k])}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-ink-3">Solo cuentan los posts publicados desde Marketor en Facebook, Instagram o LinkedIn. LinkedIn no da estadísticas de perfiles personales.</p>
          </Section>
        </>
      )}
    </>
  );
}

export default function Page(props: PageProps<"/marcas/[slug]/resultados">) {
  return (
    <Suspense fallback={<EsqueletoResultados />}>
      <Contenido {...props} />
    </Suspense>
  );
}
