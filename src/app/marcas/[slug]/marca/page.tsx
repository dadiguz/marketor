import { Suspense } from "react";
import { notFound } from "next/navigation";
import { marcaDe } from "@/lib/queries";
import { archivosDe, IDIOMAS, leerDoc, REDES } from "@/lib/marca";
import { PageTitle, Section, Badge, Fold } from "@/components/ui";
import { conexionDe } from "@/lib/meta";
import { hayAlmacen } from "@/lib/almacen";
import { ActionButton, Subir } from "@/components/client";
import { borrarArchivo, desconectarMeta, eliminarMarca } from "@/app/actions";
import { ConectarMetaForm, IdentidadForm, PublicacionForm, RedesForm } from "./forms";

const LOGOS = [
  ["logo", "Logo para fondo oscuro", "#1f1e1d"],
  ["logo-claro", "Logo para fondo claro", "#f3efe6"],
  ["isotipo", "Isotipo (símbolo solo)", "#1f1e1d"],
] as const;

async function Contenido({ params }: PageProps<"/marcas/[slug]/marca">) {
  const { slug } = await params;
  const b = await marcaDe(slug);
  if (!b) notFound();
  const doc = leerDoc(b);
  const logos = archivosDe(b.slug, "logos");
  const fotos = archivosDe(b.slug, "fotos");
  const fuentes = archivosDe(b.slug, "fuentes");
  const subir = `/api/marcas/${b.slug}/archivos`;
  const meta = conexionDe(b.id);
  const almacen = await hayAlmacen();
  const archivo = (carpeta: string, f: string) => `/api/archivo/marcas/${b.slug}/${carpeta}/${encodeURIComponent(f)}`;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle sub="Con esto se redactan los posts y se arman sus imágenes. Nada de esto vive en el código: se exporta e importa como un paquete.">Marca y redes</PageTitle>
        <a href={`/api/marcas/${b.slug}/exportar`} download className="btn">Exportar marca (.zip)</a>
      </div>

      <Section title="Identidad">
        <IdentidadForm slug={b.slug} doc={doc} />
      </Section>

      <Section title="Logos">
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

      <Section title={`Fotos de la marca (${fotos.length})`}>
        <p className="mb-3 text-sm text-ink-2">Fotos propias (equipo, oficina, producto) para la plantilla con foto. Ponles nombres descriptivos: Claude elige por el nombre del archivo.</p>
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

      <Section title={`Archivos de tipografía (${fuentes.length})`}>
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
      </Section>

      <Section title="Redes">
        <p className="mb-3 text-sm text-ink-2">El idioma y los días de cada red. Los posts nuevos se agendan en el siguiente día libre de su red.</p>
        <RedesForm slug={b.slug} redes={doc.redes} nombres={REDES} idiomas={Object.entries(IDIOMAS)} />
      </Section>

      <Section title="Facebook e Instagram" aside={meta ? <Badge tone="ok">Conectada</Badge> : <Badge>Sin conectar</Badge>}>
        {meta ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <p className="text-sm">
                Página de Facebook: <span className="font-medium">{meta.pagina}</span>
                <br />
                Instagram: {meta.igUsuario ? <span className="font-medium">@{meta.igUsuario}</span> : <span className="text-ink-2">la página no tiene una cuenta profesional de Instagram vinculada</span>}
              </p>
              <ActionButton action={desconectarMeta.bind(null, b.slug)} className="btn btn-quiet" confirm="¿Desconectar Facebook e Instagram de esta marca? Los tokens se borran de este equipo.">Desconectar</ActionButton>
            </div>
            {meta.igUsuario && !almacen && (
              <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">Para publicar en Instagram falta el almacenamiento de imágenes. Agrega el token de Vercel Blob en Ajustes.</p>
            )}
            <p className="text-sm text-ink-2">
              Con la cuenta conectada, cada post aprobado tiene el botón “Publicar ahora”. Si además enciendes la publicación automática, los posts aprobados salen solos a su fecha y hora mientras esta app esté abierta; un post con más de un día de atraso ya no sale solo.
            </p>
            <PublicacionForm slug={b.slug} auto={meta.auto} conInstagram={!!meta.igUsuario} />
          </div>
        ) : (
          <>
            <p className="mb-3 text-sm text-ink-2">Se conecta con tu propia app de Meta, una sola vez. Los tokens se guardan en el llavero de este equipo.</p>
            <Fold title="Pasos para conectar (unos 15 minutos)" open>
              <ol className="mb-4 list-decimal space-y-2 pl-5 text-sm text-ink-2">
                <li>
                  En <a href="https://developers.facebook.com/apps/" target="_blank" rel="noreferrer noopener" className="text-accent underline underline-offset-4">developers.facebook.com/apps</a> crea una app de tipo Negocio. En Configuración → Básica copia el App ID y el App Secret.
                </li>
                <li>Pon la app en modo Live (activo). En modo desarrollo los posts solo los ven quienes tienen un rol en la app.</li>
                <li>
                  Abre el <a href="https://developers.facebook.com/tools/explorer/" target="_blank" rel="noreferrer noopener" className="text-accent underline underline-offset-4">Explorador de la Graph API</a>, elige tu app y genera un token de usuario con estos permisos:{" "}
                  <code className="font-mono text-xs">pages_show_list, pages_read_engagement, pages_manage_posts, instagram_basic, instagram_content_publish</code>. Si la página pertenece a un portafolio comercial, agrega <code className="font-mono text-xs">business_management</code>.
                </li>
                <li>Cuando Facebook pregunte, elige la página de la marca y su cuenta de Instagram. Instagram debe ser una cuenta profesional vinculada a esa página.</li>
                <li>Pega aquí los tres datos y pulsa Conectar.</li>
              </ol>
              <ConectarMetaForm slug={b.slug} />
            </Fold>
          </>
        )}
      </Section>

      <Section title="Eliminar">
        <ActionButton action={eliminarMarca.bind(null, b.slug)} className="btn btn-quiet" confirm={`¿Eliminar la marca “${b.nombre}” con todos sus posts, topics y archivos? No se puede deshacer. Exporta antes si quieres conservarla.`}>
          Eliminar esta marca
        </ActionButton>
      </Section>
    </>
  );
}

export default function Page(props: PageProps<"/marcas/[slug]/marca">) {
  return (
    <Suspense fallback={<p className="text-sm text-ink-3">Cargando…</p>}>
      <Contenido {...props} />
    </Suspense>
  );
}
