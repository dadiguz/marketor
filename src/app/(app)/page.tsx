import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import { sidebarBrands } from "@/lib/queries";
import { listarCuentas } from "@/lib/meta";
import { PageTitle, Empty, Section, Esqueleto } from "@/components/ui";
import { ImportarMarcaForm, NuevaMarcaForm } from "./home-forms";
import { Avatar } from "@/components/persona";
import { PersonaFilter } from "@/components/persona-filter";
import { deParam, equipo } from "@/lib/responsables";
import { quienSiHay } from "@/lib/sesion";

async function HomeContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Sin io() el build intentaría leer la base al prerenderizar.
  await io();
  const [todas, cuentas, miembros, yo, sp] = await Promise.all([sidebarBrands(), listarCuentas(), equipo(), quienSiHay(), searchParams]);
  const de = deParam(sp.de, miembros);
  const brands = de === null ? todas : todas.filter((b) => (de === "nadie" ? b.responsable === null : b.responsable === de));
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle>Marcas</PageTitle>
        {todas.length > 0 && <PersonaFilter equipo={miembros} yo={yo?.id ?? null} activo={de} ruta="/" />}
      </div>
      {todas.length === 0 ? (
        <Empty>Todavía no hay marcas. Crea una o importa el paquete que te compartieron.</Empty>
      ) : brands.length === 0 ? (
        <Empty>Ninguna marca con ese responsable.</Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {brands.map((b) => (
            <Link key={b.slug} href={`/marcas/${b.slug}`} className="card block p-6 transition hover:border-line-strong">
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-serif text-2xl">{b.nombre}</h2>
                {b.responsableNombre && (
                  <span className="mt-1 inline-flex" title={`La lleva ${b.responsableNombre}${b.responsableAsignado ? "" : " (la creó; sin responsable)"}`} data-tutorial="marca-responsable">
                    <Avatar nombre={b.responsableNombre} foto={b.responsableFoto} size={24} className={b.responsableAsignado ? "" : "opacity-70"} />
                  </span>
                )}
              </div>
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
        <Section title="Nueva marca" tutorial="nueva-marca">
          <NuevaMarcaForm cuentas={cuentas.map((c) => ({ id: c.id, nombre: c.nombre, ig: c.ig_usuario }))} />
        </Section>
        <Section title="Importar una marca" info={<>Acepta el paquete .zip que exporta Marketor (marca.md, logos, fotos, tipografías y referencias) o solo el archivo marca.md. Importar de nuevo actualiza la marca y conserva sus posts.</>}>
                    <ImportarMarcaForm />
        </Section>
      </div>
    </>
  );
}

export default function Home(props: PageProps<"/">) {
  return (
    <Suspense fallback={<Esqueleto />}>
      <HomeContent searchParams={props.searchParams} />
    </Suspense>
  );
}
