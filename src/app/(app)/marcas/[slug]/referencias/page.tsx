import { EsqueletoReferencias } from "@/components/skeleton";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { marcaDe } from "@/lib/queries";
import { leyendoRefs, listarRefs } from "@/lib/referencias";
import { PageTitle, Section, Empty, Badge, RedChip } from "@/components/ui";
import { ActionButton, AutoRefresh, Subir } from "@/components/client";
import { leerReferencias, quitarReferencia } from "@/app/actions";

async function Contenido({ params }: PageProps<"/marcas/[slug]/referencias">) {
  const { slug } = await params;
  const b = await marcaDe(slug);
  if (!b) notFound();
  const refs = await listarRefs(b.id);
  const pendientes = refs.filter((r) => !r.analizado).length;
  const leyendo = leyendoRefs(b.id);

  return (
    <>
      {leyendo && <AutoRefresh seconds={4} />}
      <PageTitle info="Capturas de posts que te gustan. Claude las usa como guía de estilo; nunca se republican.">Referencias</PageTitle>

      <Section title="Subir screenshots" tutorial="subir-referencias">
        <Subir url={`/api/marcas/${b.slug}/archivos`} campos={{ carpeta: "referencias" }} accept="image/png,image/jpeg,image/webp,image/gif" label="Elegir imágenes" ayuda="Arrastra aquí los screenshots o elígelos con el botón. PNG, JPG o WebP." />
      </Section>

      <Section
        title={`Referencias (${refs.length})`}
        aside={
          leyendo ? <Badge tone="accent">Leyendo con Claude…</Badge> : pendientes > 0 ? <ActionButton action={leerReferencias.bind(null, b.slug)} className="btn btn-sm btn-primary">Leer {pendientes} con Claude</ActionButton> : undefined
        }
      >
        {refs.length === 0 ? (
          <Empty>Todavía no hay referencias. Sin ellas Claude redacta solo con la voz de la marca.</Empty>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {refs.map((r) => (
              <div key={r.id} className="card flex min-w-0 gap-4 p-4">
                <a href={`/api/archivo/marcas/${b.slug}/referencias/${encodeURIComponent(r.archivo)}`} target="_blank" rel="noreferrer" className="block h-28 w-20 shrink-0 overflow-hidden rounded-lg border border-line bg-[#f1efe8]" aria-label={`Abrir ${r.archivo}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/archivo/marcas/${b.slug}/referencias/${encodeURIComponent(r.archivo)}?w=240`} alt="" className="h-full w-full object-cover object-top" loading="lazy" />
                </a>
                <div className="min-w-0 flex-1 text-sm">
                  {r.analizado ? (
                    <>
                      <RedChip red={r.red} />
                      <p className="mt-1.5 line-clamp-2 font-medium">{r.tema}</p>
                      <details className="mt-1 text-xs text-ink-2">
                        <summary className="cursor-pointer hover:text-ink">Lo que leyó Claude</summary>
                        <p className="mt-1.5"><span className="font-medium">Tipo:</span> {r.tipo}</p>
                        <p className="mt-1"><span className="font-medium">Tono:</span> {r.tono}</p>
                        <p className="mt-1"><span className="font-medium">Estructura:</span> {r.estructura}</p>
                      </details>
                    </>
                  ) : (
                    <>
                      <Badge tone={r.error ? "bad" : "warn"}>{r.error ? "No se pudo leer" : "Sin leer"}</Badge>
                      <p className="mt-1.5 text-xs text-ink-2">{r.error ?? r.archivo}</p>
                    </>
                  )}
                  <div className="mt-2">
                    <ActionButton action={quitarReferencia.bind(null, b.slug, r.id)} className="btn btn-sm btn-quiet" confirm="¿Quitar esta referencia?">Quitar</ActionButton>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}

export default function Page(props: PageProps<"/marcas/[slug]/referencias">) {
  return (
    <Suspense fallback={<EsqueletoReferencias />}>
      <Contenido {...props} />
    </Suspense>
  );
}
