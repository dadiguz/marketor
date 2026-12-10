import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { marcaDe } from "@/lib/queries";
import { formatosPara, imagenAd, listarAds, OBJETIVOS, PLATAFORMAS, plataformasDe } from "@/lib/ads";
import { PageTitle, Section, Empty, Badge, Esqueleto } from "@/components/ui";
import { Avatar } from "@/components/persona";
import { AutoRefresh } from "@/components/client";
import { NuevoAd } from "./nuevo";
import { PersonaFilter } from "@/components/persona-filter";
import { deParam, equipo } from "@/lib/responsables";
import { quienSiHay } from "@/lib/sesion";

const ESTADO = { generando: ["Generando", "accent"], borrador: ["Borrador", "warn"], aprobado: ["Aprobado", "ok"], fallido: ["Falló", "bad"] } as const;

async function Contenido({ params, searchParams }: PageProps<"/marcas/[slug]/ads">) {
  const { slug } = await params;
  const sp = await searchParams;
  const b = await marcaDe(slug);
  if (!b) notFound();
  const [miembros, yo] = await Promise.all([equipo(), quienSiHay()]);
  const de = deParam(sp.de, miembros);
  const ads = await listarAds(b.id, de);
  return (
    <>
      {ads.some((a) => a.estado === "generando") && <AutoRefresh seconds={5} />}
      <PageTitle info="Assets para campañas de pago: imágenes en los tamaños de Meta, LinkedIn y Google Display, con sus textos. La campaña se arma en cada plataforma con el paquete que descargas aquí.">Anuncios</PageTitle>
      <Section title="Nuevo anuncio" tutorial="nuevo-anuncio">
        <NuevoAd slug={b.slug} objetivos={Object.entries(OBJETIVOS)} plataformas={Object.entries(PLATAFORMAS)} />
      </Section>
      <Section title={`Anuncios (${ads.length})`} aside={<PersonaFilter equipo={miembros} yo={yo?.id ?? null} activo={de} ruta={`/marcas/${b.slug}/ads`} />}>
        {ads.length === 0 ? (
          <Empty>{de === "nadie" ? "No hay anuncios sin responsable." : de !== null ? "No hay anuncios de esa persona." : "Todavía no hay anuncios."}</Empty>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {ads.map((a) => {
              const [label, tone] = ESTADO[a.estado];
              const f = formatosPara(plataformasDe(a)).includes("cuadrado") ? "cuadrado" : formatosPara(plataformasDe(a))[0];
              return (
                <Link key={a.id} href={`/marcas/${b.slug}/ads/${a.id}`} className="card block overflow-hidden transition hover:border-line-strong">
                  <div className="aspect-square bg-[#f1efe8]">
                    {a.estado !== "generando" && a.estado !== "fallido" && f && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={imagenAd(a.id, 1, f, a.actualizado_en, 480)} alt="" className="h-full w-full object-cover" loading="lazy" />
                    )}
                  </div>
                  <div className="space-y-1.5 p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={tone}>{label}</Badge>
                      <span className="text-xs text-ink-2">{OBJETIVOS[a.objetivo]}</span>
                      {a.responsable_nombre && (
                        <span className="ml-auto inline-flex" title={`Lo lleva ${a.responsable_nombre}${a.asignado_id ? "" : " (sin asignar)"}`} data-tutorial="anuncio-responsable">
                          <Avatar nombre={a.responsable_nombre} foto={a.responsable_foto} size={18} className={a.asignado_id ? "" : "opacity-70"} />
                        </span>
                      )}
                    </div>
                    <p className="line-clamp-2 font-medium">{a.nombre}</p>
                    <p className="text-xs text-ink-3">{plataformasDe(a).map((p) => PLATAFORMAS[p].split(" (")[0]).join(" · ")}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </Section>
    </>
  );
}

export default function Page(props: PageProps<"/marcas/[slug]/ads">) {
  return (
    <Suspense fallback={<Esqueleto />}>
      <Contenido {...props} />
    </Suspense>
  );
}
