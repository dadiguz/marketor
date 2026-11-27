import { Suspense } from "react";
import { notFound } from "next/navigation";
import { marcaDe } from "@/lib/queries";
import { all } from "@/lib/db";
import { REDES, redesDe, TIPOS } from "@/lib/marca";
import { DAILYDEV, POR_LECTURA, X_USD_POR_POST } from "@/lib/fuentes";
import { PageTitle, Section, Empty, Badge, Fold } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { estadoTopic, proponerTopics, leerFuentesAhora, leerGratis as leerTodas, quitarFuente } from "@/app/actions";
import { GenerarForm, NuevaFuente, NuevoTopic } from "./forms";

type Topic = { id: number; titulo: string; notas: string; tipo: string; url: string; estado: string; creado_por: string; pilar: string | null; posts: number };

async function Contenido({ params }: PageProps<"/marcas/[slug]/topics">) {
  const { slug } = await params;
  const b = await marcaDe(slug);
  if (!b) notFound();
  const topics = all<Topic>(
    `SELECT t.id, t.titulo, t.notas, t.tipo, t.url, t.estado, t.creado_por, p.nombre pilar, (SELECT COUNT(*) FROM posts x WHERE x.topic_id = t.id) posts
     FROM topics t LEFT JOIN pillars p ON p.id = t.pillar_id WHERE t.brand_id = ? ORDER BY t.id DESC LIMIT 300`,
    b.id,
  );
  const nuevos = topics.filter((t) => t.estado === "nuevo");
  const otros = topics.filter((t) => t.estado !== "nuevo");
  const pilares = all<{ id: number; nombre: string }>("SELECT id, nombre FROM pillars WHERE brand_id = ? ORDER BY id", b.id);
  const fuentes = all<{ id: number; nombre: string; tipo: string; url: string; ultima_lectura: string | null; ultimo_error: string | null }>("SELECT id, nombre, tipo, url, ultima_lectura, ultimo_error FROM sources WHERE brand_id = ? ORDER BY id", b.id);
  const gratis = fuentes.filter((f) => f.tipo !== "x");
  const TIPO_FUENTE: Record<string, string> = { rss: "RSS", dailydev: "daily.dev", x: "X" };
  const redes = redesDe(b.id).filter((r) => r.activa).map((r) => ({ red: r.red, nombre: REDES[r.red] }));
  const tipo = (t: string) => TIPOS[t as keyof typeof TIPOS] ?? t;

  const fila = (t: Topic) => (
    <div className="min-w-0">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <Badge>{tipo(t.tipo)}</Badge>
        {t.pilar && <Badge tone="accent">{t.pilar}</Badge>}
      </div>
      <p className="font-medium">{t.titulo}</p>
      {t.notas && <p className="mt-1 line-clamp-2 text-sm text-ink-2">{t.notas}</p>}
      {t.url && <a href={t.url} target="_blank" rel="noreferrer noopener" className="mt-1 inline-block text-xs text-accent underline underline-offset-4">Ver fuente</a>}
    </div>
  );

  return (
    <>
      <PageTitle sub="Los temas de los que se va a publicar.">Topics</PageTitle>

      <Section title="Agregar un topic">
        <NuevoTopic slug={b.slug} tipos={Object.entries(TIPOS)} pilares={pilares} />
      </Section>

      <Section
        title={`Sin usar (${nuevos.length})`}
        aside={<ActionButton action={proponerTopics.bind(null, b.slug)} className="btn btn-sm btn-primary" pendingLabel="Buscando en la web… (hasta 2 minutos)">Proponer 3 topics</ActionButton>}
      >
        <p className="mb-3 text-sm text-ink-2">“Proponer 3 topics” hace que Claude busque en la web qué se está hablando, lo cruce con tus fuentes guardadas y deje tres temas con sus enlaces. Los sitios que encuentra se guardan como fuentes.</p>
        {nuevos.length === 0 ? (
          <Empty>No hay topics sin usar. Agrega uno arriba o lee tus fuentes.</Empty>
        ) : (
          <div className="space-y-3">
            {nuevos.map((t) => (
              <div key={t.id} className="card space-y-3 p-4">
                <div className="flex items-start justify-between gap-4">
                  {fila(t)}
                  <ActionButton action={estadoTopic.bind(null, b.slug, t.id, "descartado")} className="btn btn-sm btn-quiet">Descartar</ActionButton>
                </div>
                {redes.length > 0 ? <GenerarForm slug={b.slug} topicId={t.id} redes={redes} /> : <p className="text-sm text-warn">Activa al menos una red en “Marca y redes” para generar posts.</p>}
              </div>
            ))}
          </div>
        )}
      </Section>

      <Fold title={`Fuentes de topics (${fuentes.length})`} open={fuentes.length > 0}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-2">Blogs (RSS), daily.dev o X. Solo se leen cuando lo pides.</p>
          {gratis.length > 0 && <ActionButton action={leerTodas.bind(null, b.slug)} className="btn btn-sm" pendingLabel="Leyendo…">Leer fuentes sin costo</ActionButton>}
        </div>
        {fuentes.length > 0 && (
          <ul className="card mb-4 divide-y divide-line">
            {fuentes.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-medium"><Badge>{TIPO_FUENTE[f.tipo] ?? f.tipo}</Badge> {f.nombre}</p>
                  <p className="truncate text-xs text-ink-3">{f.tipo === "rss" ? f.url : f.tipo === "x" ? `${f.url} · cada lectura cuesta hasta US$${(POR_LECTURA * X_USD_POR_POST).toFixed(2)} (estimado)` : f.url}</p>
                  {f.ultimo_error ? <p className="text-xs text-bad">No se pudo leer: {f.ultimo_error}</p> : f.ultima_lectura ? <p className="text-xs text-ink-3">Última lectura: {f.ultima_lectura} (UTC)</p> : <p className="text-xs text-ink-3">Todavía no se ha leído.</p>}
                </div>
                <ActionButton
                  action={leerFuentesAhora.bind(null, b.slug, f.id)}
                  className="btn btn-sm"
                  pendingLabel="Leyendo…"
                  confirm={f.tipo === "x" ? `¿Leer “${f.nombre}” ahora? X cobra por cada post leído (hasta US$${(POR_LECTURA * X_USD_POR_POST).toFixed(2)} estimado).` : undefined}
                >
                  Leer
                </ActionButton>
                <ActionButton action={quitarFuente.bind(null, b.slug, f.id)} className="btn btn-sm btn-quiet" confirm={`¿Quitar la fuente “${f.nombre}”?`}>Quitar</ActionButton>
              </li>
            ))}
          </ul>
        )}
        <NuevaFuente slug={b.slug} dailydev={Object.entries(DAILYDEV)} />
      </Fold>

      {otros.length > 0 && (
        <Fold title={`Usados y descartados (${otros.length})`}>
          <div className="space-y-2">
            {otros.map((t) => (
              <div key={t.id} className="flex items-start justify-between gap-4 border-b border-line py-3">
                {fila(t)}
                <div className="flex shrink-0 items-center gap-2">
                  <Badge tone={t.estado === "usado" ? "ok" : "neutral"}>{t.estado === "usado" ? `Usado en ${t.posts} post(s)` : "Descartado"}</Badge>
                  <ActionButton action={estadoTopic.bind(null, b.slug, t.id, "nuevo")} className="btn btn-sm btn-quiet">Volver a usar</ActionButton>
                </div>
              </div>
            ))}
          </div>
        </Fold>
      )}
    </>
  );
}

export default function Page(props: PageProps<"/marcas/[slug]/topics">) {
  return (
    <Suspense fallback={<p className="text-sm text-ink-3">Cargando…</p>}>
      <Contenido {...props} />
    </Suspense>
  );
}
