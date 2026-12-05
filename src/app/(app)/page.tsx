import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import { sidebarBrands } from "@/lib/queries";
import { listarCuentas } from "@/lib/meta";
import { PageTitle, Empty, Section } from "@/components/ui";
import { ImportarMarcaForm, NuevaMarcaForm } from "./home-forms";

async function HomeContent() {
  // Sin io() el build intentaría leer la base al prerenderizar.
  await io();
  const [brands, cuentas] = await Promise.all([sidebarBrands(), listarCuentas()]);
  return (
    <>
      <PageTitle>Marcas</PageTitle>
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
          <NuevaMarcaForm cuentas={cuentas.map((c) => ({ id: c.id, nombre: c.nombre, ig: c.ig_usuario }))} />
        </Section>
        <Section title="Importar una marca" info={<>Acepta el paquete .zip que exporta Marketor (marca.md, logos, fotos, tipografías y referencias) o solo el archivo marca.md. Importar de nuevo actualiza la marca y conserva sus posts.</>}>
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
