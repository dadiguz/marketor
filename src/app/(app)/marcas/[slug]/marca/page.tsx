import { EsqueletoAjustes } from "@/components/skeleton";
import Link from "next/link";
import { ElegirCuentaForm, ConectarCuentaForm } from "@/components/cuentas";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { marcaDe } from "@/lib/queries";
import { archivosDe, IDIOMAS, leerDoc, REDES } from "@/lib/marca";
import { PageTitle, Section, Badge, Fold } from "@/components/ui";
import { conexionDe } from "@/lib/meta";
import { listarCuentas } from "@/lib/cuentas";
import { AVISO_DIAS, conexionLinkedIn, diasRestantes, seRenueva } from "@/lib/linkedin";
import { hayAlmacen } from "@/lib/almacen";
import { ActionButton, Subir } from "@/components/client";
import { asignarMarcaDe, borrarArchivo, eliminarMarca } from "@/app/actions";
import { get } from "@/lib/db";
import { equipo } from "@/lib/responsables";
import { ResponsableSelect } from "@/components/responsables";
import { IdentidadForm, PublicacionForm, PublicacionLinkedInForm, RedesForm } from "./forms";

const LOGOS = [
  ["logo", "Logo para fondo oscuro", "#1f1e1d"],
  ["logo-claro", "Logo para fondo claro", "#f3efe6"],
  ["isotipo", "Isotipo (símbolo solo)", "#1f1e1d"],
] as const;

async function Contenido({ params }: PageProps<"/marcas/[slug]/marca">) {
  const { slug } = await params;
  const b = await marcaDe(slug);
  if (!b) notFound();
  const doc = await leerDoc(b);
  const logos = archivosDe(b.slug, "logos");
  const fotos = archivosDe(b.slug, "fotos");
  const fuentes = archivosDe(b.slug, "fuentes");
  const subir = `/api/marcas/${b.slug}/archivos`;
  const [meta, linkedin, todas] = await Promise.all([conexionDe(b.id), conexionLinkedIn(b.id), listarCuentas()]);
  const cuentas = todas.filter((c) => c.proveedor === "meta");
  const cuentasLi = todas.filter((c) => c.proveedor === "linkedin");
  const diasLi = linkedin ? diasRestantes(linkedin.venceEn) : null;
  const avisoLi = linkedin && diasLi !== null && (diasLi < 0 || (diasLi <= AVISO_DIAS && !seRenueva(linkedin.renovableHasta)));
  const almacen = await hayAlmacen();
  const [miembros, duenos] = await Promise.all([
    equipo(),
    get<{ responsable_id: number | null }>("SELECT responsable_id FROM brands WHERE id = ?", b.id),
  ]);
  const archivo = (carpeta: string, f: string) => `/api/archivo/marcas/${b.slug}/${carpeta}/${encodeURIComponent(f)}`;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle info="Con esto se redactan los posts y se arman sus imágenes. Se exporta e importa como un paquete .zip.">Marca y redes</PageTitle>
        <a href={`/api/marcas/${b.slug}/exportar`} download className="btn">Exportar marca (.zip)</a>
      </div>

      <Section
        title="Responsable de la marca"
        tutorial="marca-responsable-ajuste"
        info="Lo que crea un agente para esta marca queda asignado a quien la lleva. Si no tiene responsable, queda sin asignar."
      >
        <ResponsableSelect
          equipo={miembros}
          asignado={duenos?.responsable_id ?? null}
          action={asignarMarcaDe.bind(null, b.slug)}
          label="La lleva"
          sinAsignar="Sin responsable"
        />
      </Section>

      <Section title="Identidad" tutorial="marca-identidad">
        <IdentidadForm slug={b.slug} doc={doc} />
      </Section>

      <Section title="Logos" tutorial="marca-logos">
        <div className="grid gap-4 sm:grid-cols-3">
          {LOGOS.map(([base, label, fondo]) => {
            const f = logos.find((x) => x.replace(/\.[a-z0-9]+$/i, "") === base);
            return (
              <div key={base} className="card p-4">
                <p className="mb-2 text-sm font-medium">{label}</p>
                <div className="mb-3 flex h-24 items-center justify-center rounded-lg border border-line p-4" style={{ background: fondo }}>
                  {f ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={archivo("logos", f)} alt={label} className="max-h-full max-w-full" />
                  ) : (
                    <span className="text-xs" style={{ color: fondo === "#1f1e1d" ? "#9a988f" : "#6b6a65" }}>Sin archivo: se usa el nombre</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Subir url={subir} campos={{ carpeta: "logos", como: base }} accept=".svg,.png,.jpg,.jpeg,.webp" multiple={false} label={f ? "Reemplazar" : "Subir"} compacto />
                  {f && <ActionButton action={borrarArchivo.bind(null, b.slug, "logos", f)} className="btn btn-sm btn-quiet" confirm={`¿Quitar ${f}?`}>Quitar</ActionButton>}
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      <Section title={`Fotos de la marca (${fotos.length})`} info={<>Fotos propias. Ponles nombres descriptivos: Claude elige por el nombre del archivo.</>}>
        {fotos.length > 0 && (
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {fotos.map((f) => (
              <figure key={f} className="card overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={archivo("fotos", f)} alt="" className="h-28 w-full object-cover" loading="lazy" />
                <figcaption className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                  <span className="truncate text-xs text-ink-2" title={f}>{f}</span>
                  <ActionButton action={borrarArchivo.bind(null, b.slug, "fotos", f)} className="btn btn-sm btn-quiet" confirm={`¿Quitar ${f}?`}>Quitar</ActionButton>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
        <Subir url={subir} campos={{ carpeta: "fotos" }} accept="image/png,image/jpeg,image/webp" label="Elegir fotos" ayuda="Arrastra aquí las fotos o elígelas con el botón. JPG, PNG o WebP." />
      </Section>

      <Fold title={`Archivos de tipografía propia (${fuentes.length})`}>
        <p className="mb-3 text-sm text-ink-2">Opcional. Si la tipografía está en Google Fonts basta con escribir su nombre en Identidad. Si es propia, sube sus archivos con el nombre de la familia (por ejemplo “MiFuente-Bold.woff2”).</p>
        {fuentes.length > 0 && (
          <ul className="card mb-4 divide-y divide-line">
            {fuentes.map((f) => (
              <li key={f} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                <span className="truncate font-mono text-xs">{f}</span>
                <ActionButton action={borrarArchivo.bind(null, b.slug, "fuentes", f)} className="btn btn-sm btn-quiet" confirm={`¿Quitar ${f}?`}>Quitar</ActionButton>
              </li>
            ))}
          </ul>
        )}
        <Subir url={subir} campos={{ carpeta: "fuentes" }} accept=".woff,.woff2,.ttf,.otf" label="Subir tipografías" compacto />
      </Fold>

      <Section title="Redes" tutorial="marca-redes" info={<>El idioma y los días de cada red. Los posts nuevos se agendan en el siguiente día libre de su red.</>}>
        <RedesForm slug={b.slug} redes={(doc).redes} nombres={REDES} idiomas={Object.entries(IDIOMAS)} />
      </Section>

      <Section
        id="meta"
        title="Facebook e Instagram"
        info="Cada marca usa una de las cuentas conectadas; una cuenta puede servir a varias marcas. Con cuenta, los posts aprobados tienen “Publicar ahora”, y con la publicación automática salen solos a su fecha y hora (uno con más de un día de atraso ya no sale solo)."
        aside={meta ? <Badge tone="ok">{meta.pagina}</Badge> : <Badge>Sin cuenta</Badge>}
      >
        <div className="card space-y-5 p-5">
          <ElegirCuentaForm slug={b.slug} cuentas={cuentas.map((c) => ({ id: c.id, nombre: c.nombre, ig: c.ig_usuario }))} actual={meta?.cuentaId ?? null} />
          {meta?.igUsuario && !almacen && (
            <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">Para publicar en Instagram, la app debe estar en un dominio público con https (AUTH_URL) o tener el token de Vercel Blob en Ajustes.</p>
          )}
          {meta && <PublicacionForm slug={b.slug} auto={meta.auto} conInstagram={!!meta.igUsuario} />}
          <details className="border-t border-line pt-4">
            <summary className="cursor-pointer text-sm text-ink-2 hover:text-ink">Conectar otra cuenta</summary>
            <div className="pt-4"><ConectarCuentaForm slug={b.slug} /></div>
          </details>
        </div>
      </Section>

      <Section
        id="linkedin"
        title="LinkedIn"
        info="Un perfil o una página de empresa conectada en Cuentas. Si el post tiene carrusel en PDF se publica como documento; si no, con sus imágenes."
        aside={linkedin ? <Badge tone="ok">{linkedin.nombre}</Badge> : <Badge>Sin cuenta</Badge>}
      >
        <div className="card space-y-5 p-5">
          {cuentasLi.length ? (
            <ElegirCuentaForm
              slug={b.slug}
              proveedor="linkedin"
              cuentas={cuentasLi.map((c) => ({ id: c.id, nombre: c.nombre, detalle: c.tipo === "organizacion" ? "página de empresa" : "perfil" }))}
              actual={linkedin?.cuentaId ?? null}
            />
          ) : (
            <p className="text-sm text-ink-2">Todavía no hay cuentas de LinkedIn. <Link href="/cuentas" className="text-accent underline underline-offset-4">Conecta LinkedIn en Cuentas</Link>.</p>
          )}
          {avisoLi && (
            <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
              {diasLi! < 0 ? "El token de LinkedIn venció." : `El token de LinkedIn vence en ${diasLi} días.`}{" "}
              <a href={`/api/linkedin/conectar${linkedin!.tipo === "organizacion" ? "?paginas=1" : ""}`} className="font-medium underline underline-offset-4">Reconectar</a>
            </p>
          )}
          {linkedin && <PublicacionLinkedInForm slug={b.slug} auto={linkedin.auto.linkedin} />}
        </div>
      </Section>

      <Fold title="Eliminar esta marca">
        <ActionButton action={eliminarMarca.bind(null, b.slug)} className="btn btn-quiet" confirm={`¿Eliminar la marca “${b.nombre}” con todos sus posts, topics y archivos? No se puede deshacer. Exporta antes si quieres conservarla.`}>
          Eliminar esta marca
        </ActionButton>
      </Fold>
    </>
  );
}

export default function Page(props: PageProps<"/marcas/[slug]/marca">) {
  return (
    <Suspense fallback={<EsqueletoAjustes secciones={4} />}>
      <Contenido {...props} />
    </Suspense>
  );
}
