import { Suspense } from "react";
import Link from "next/link";
import { sidebarBrands } from "@/lib/queries";
import { PageTitle, Empty, Section } from "@/components/ui";
import { ImportarMarcaForm, NuevaMarcaForm } from "./home-forms";

async function HomeContent() {
  const brands = await sidebarBrands();
  return (
    <>
      <PageTitle sub="Cada marca tiene su identidad, sus redes, sus topics y su calendario.">Marcas</PageTitle>
      {brands.length === 0 ? (
        <Empty>Todavía no hay marcas. Crea una o importa el paquete que te compartieron.</Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {brands.map((b) => (
            <Link key={b.slug} href={`/marcas/${b.slug}`} className="card block p-6 transition hover:border-line-strong">
              <h2 className="font-serif text-2xl">{b.nombre}</h2>
              <dl className="mt-5 grid grid-cols-3 gap-2">
                <div>
                  <dt className="text-xs text-ink-2">Toca publicar</dt>
                  <dd className="font-serif text-2xl">{b.hoy}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-2">Por revisar</dt>
                  <dd className="font-serif text-2xl">{b.borradores}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-2">Topics sin usar</dt>
                  <dd className="font-serif text-2xl">{b.topics}</dd>
                </div>
              </dl>
            </Link>
          ))}
        </div>
      )}
      <div id="nueva" className="mt-12 scroll-mt-6">
        <Section title="Nueva marca">
          <NuevaMarcaForm />
        </Section>
        <Section title="Importar una marca">
          <p className="mb-3 text-sm text-ink-2">Acepta el paquete .zip que exporta Marketor (marca.md, logos, fotos, tipografías y referencias) o solo el archivo marca.md. Importar de nuevo actualiza la marca y conserva sus posts.</p>
          <ImportarMarcaForm />
        </Section>
      </div>
    </>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<p className="text-sm text-ink-3">Cargando…</p>}>
      <HomeContent />
    </Suspense>
  );
}
