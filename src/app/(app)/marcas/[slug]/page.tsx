import { EsqueletoPendientes } from "@/components/skeleton";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { marcaDe } from "@/lib/queries";
import { listarPosts, huecos } from "@/lib/posts";
import { hoy, fechaLarga } from "@/lib/fechas";
import { getSecret } from "@/lib/secrets";
import { get } from "@/lib/db";
import { PageTitle, Section, Empty, RedChip } from "@/components/ui";
import { ActionButton, AutoRefresh } from "@/components/client";
import { PostCard } from "@/components/post-card";
import { cambiarEstado, publicarAhora } from "@/app/actions";
import { avisoDePost, conexionesDe, cuentaPara, publicable, redesAuto } from "@/lib/cuentas";
import { PublicarAhora } from "@/components/publicar";
import { REDES } from "@/lib/marca";
import { PersonaFilter } from "@/components/persona-filter";
import { deParam, equipo } from "@/lib/responsables";
import { quienSiHay } from "@/lib/sesion";

async function Contenido({ params, searchParams }: PageProps<"/marcas/[slug]">) {
  const { slug } = await params;
  const sp = await searchParams;
  const b = await marcaDe(slug);
  if (!b) notFound();
  const [miembros, yo] = await Promise.all([equipo(), quienSiHay()]);
  const de = deParam(sp.de, miembros);
  const posts = await listarPosts(b.id, de);
  const toca = posts.filter((p) => p.estado === "aprobado" && p.fecha && p.fecha <= hoy());
  const revisar = posts.filter((p) => p.estado === "borrador");
  const fallidos = posts.filter((p) => p.estado === "fallido");
  const generando = posts.filter((p) => p.estado === "generando");
  const faltan = await huecos(b.id,7);
  const meta = await conexionesDe(b.id);
  const topics = (await get<{ c: number }>("SELECT COUNT(*) c FROM topics WHERE brand_id = ? AND estado = 'nuevo'", b.id))?.c ?? 0;
  const sinLlave = !(await getSecret("anthropic_api_key"));
  const base = `/marcas/${b.slug}`;
  const alDia = !toca.length && !revisar.length && !fallidos.length && !generando.length && !faltan.length;

  return (
    <>
      {generando.length > 0 && <AutoRefresh seconds={4} />}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle info="Lo que hay que hacer hoy, en orden: publicar lo que ya toca, revisar borradores y llenar los días sin post.">Pendientes de {b.nombre}</PageTitle>
        <Link href={`${base}/calendario`} className="btn btn-primary">Proponer semana</Link>
      </div>
      <div className="mb-6">
        <PersonaFilter equipo={miembros} yo={yo?.id ?? null} activo={de} ruta={base} />
      </div>

      {sinLlave && (
        <p className="mb-8 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
          Falta conectar Claude para generar posts. <Link href="/ajustes" className="font-medium underline underline-offset-4">Ir a Ajustes</Link>
        </p>
      )}
      {alDia && <Empty>{de !== null ? "Nada pendiente de esa persona, y la próxima semana está cubierta." : "Todo al día: no hay posts por publicar ni por revisar, y la próxima semana está cubierta."}</Empty>}

      {generando.length > 0 && (
        <Section title={`Generando (${generando.length})`}>
          <div className="space-y-3">{generando.map((p) => <PostCard key={p.id} slug={b.slug} post={p} />)}</div>
        </Section>
      )}

      {toca.length > 0 && (
        <Section title={`Toca publicar (${toca.length})`} info={<>En las redes conectadas usa “Publicar ahora”{redesAuto(meta).length ? " (las que tienen publicación automática salen solas en menos de un minuto)" : ""}. En las demás, descarga el paquete, publícalo a mano y márcalo como publicado.</>}>
          <div className="space-y-3">
            {toca.map((p) => (
              <PostCard key={p.id} slug={b.slug} post={p} aviso={avisoDePost(p, meta, b)}>
                {publicable(meta, p.red) ? (
                  <PublicarAhora
                    id={p.id}
                    action={publicarAhora.bind(null, b.slug, p.id)}
                    red={REDES[p.red]}
                    cuenta={cuentaPara(meta, p.red)}
                    titulo={p.titulo}
                    agendado={p.fecha ? `${fechaLarga(p.fecha)}${p.hora ? `, ${p.hora}` : ""}` : null}
                    lleva={p.responsable_id && p.responsable_id !== yo?.id ? (p.responsable_nombre ?? null) : null}
                  />
                ) : (
                  <>
                    <a href={`/api/posts/${p.id}/paquete`} download className="btn">Descargar paquete</a>
                    <ActionButton action={cambiarEstado.bind(null, b.slug, p.id, "publicado")} className="btn btn-primary">Marcar publicado</ActionButton>
                  </>
                )}
              </PostCard>
            ))}
          </div>
        </Section>
      )}

      {revisar.length > 0 && (
        <Section title={`Por revisar (${revisar.length})`}>
          <div className="space-y-3">
            {revisar.map((p) => (
              <PostCard key={p.id} slug={b.slug} post={p}>
                <Link href={`${base}/posts/${p.id}`} className="btn">Revisar</Link>
                <ActionButton action={cambiarEstado.bind(null, b.slug, p.id, "aprobado")} className="btn btn-primary">Aprobar</ActionButton>
              </PostCard>
            ))}
          </div>
        </Section>
      )}

      {fallidos.length > 0 && (
        <Section title={`Fallaron (${fallidos.length})`}>
          <div className="space-y-3">
            {fallidos.map((p) => (
              <PostCard key={p.id} slug={b.slug} post={p}>
                <Link href={`${base}/posts/${p.id}`} className="btn">Abrir</Link>
              </PostCard>
            ))}
          </div>
        </Section>
      )}

      {faltan.length > 0 && (
        <Section title={`Días sin post en los próximos 7 días (${faltan.length})`}>
          <ul className="card divide-y divide-line">
            {faltan.map((h) => (
              <li key={`${h.fecha}-${h.red}`} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className="w-56">{fechaLarga(h.fecha)}</span>
                <RedChip red={h.red} />
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-ink-2">
            {topics > 0 ? `Hay ${topics} topic(s) sin usar. “Llenar la próxima semana” genera un post por cada día que falta.` : "No quedan topics sin usar."}{" "}
            <Link href={`${base}/topics`} className="text-accent underline underline-offset-4">Ir a Topics</Link>
          </p>
        </Section>
      )}
    </>
  );
}

export default function Page(props: PageProps<"/marcas/[slug]">) {
  return (
    <Suspense fallback={<EsqueletoPendientes />}>
      <Contenido {...props} />
    </Suspense>
  );
}
