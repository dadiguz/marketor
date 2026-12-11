import { EsqueletoPosts } from "@/components/skeleton";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { marcaDe } from "@/lib/queries";
import { estadoDe, listarPosts } from "@/lib/posts";
import { REDES, redesDe } from "@/lib/marca";
import { PageTitle, Empty } from "@/components/ui";
import { AutoRefresh } from "@/components/client";
import { PostCard } from "@/components/post-card";
import { MAX_PROPUESTAS } from "@/lib/proponer";
import { PostEnBlanco, ProponerPosts } from "./forms";
import { Casilla, Seleccion } from "./seleccion";
import { PersonaFilter } from "@/components/persona-filter";
import { deParam, equipo } from "@/lib/responsables";
import { quienSiHay } from "@/lib/sesion";
import { avisoDePost, conexionesDe, conGestion, cuentaPara, publicable } from "@/lib/cuentas";
import { fechaLarga } from "@/lib/fechas";
import { borrarDeRed, publicarAhora } from "@/app/actions";
import { PublicarAhora } from "@/components/publicar";
import { BorrarDeRed } from "@/components/borrar-de-red";
import { resultadosDe } from "@/lib/resultados";

const FILTROS = [
  ["todos", "Todos"],
  ["borrador", "Borradores"],
  ["agendado", "Agendados"],
  ["publicado", "Publicados"],
  ["fallido", "Fallidos"],
] as const;

async function Contenido({ params, searchParams }: PageProps<"/marcas/[slug]/posts">) {
  const { slug } = await params;
  const sp = await searchParams;
  const b = await marcaDe(slug);
  if (!b) notFound();
  const filtro = FILTROS.find(([k]) => k === sp.estado)?.[0] ?? "todos";
  const [miembros, yo] = await Promise.all([equipo(), quienSiHay()]);
  const de = deParam(sp.de, miembros);
  const todos = await listarPosts(b.id, de);
  const clave = (p: (typeof todos)[number]) => {
    const k = estadoDe(p).clave;
    return k === "aprobado" ? "agendado" : k === "generando" ? "borrador" : k;
  };
  const posts = filtro === "todos" ? todos : (todos).filter((p) => clave(p) === filtro);
  const conexiones = await conexionesDe(b.id);
  const resultados = await resultadosDe(posts.filter((p) => p.estado === "publicado").map((p) => p.id));
  const redes = (await redesDe(b.id)).filter((r) => r.activa).map((r) => ({ red: r.red, nombre: REDES[r.red] }));
  const base = `/marcas/${b.slug}/posts`;
  const conDe = (q: string) => (de === null ? q : `${q}${q.includes("?") ? "&" : "?"}de=${de}`);

  return (
    <>
      {(todos).some((p) => p.estado === "generando") && <AutoRefresh seconds={4} />}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle>Posts</PageTitle>
        {redes.length > 0 && <PostEnBlanco slug={b.slug} redes={redes} />}
      </div>
      {redes.length > 0 && <ProponerPosts slug={b.slug} redes={redes} max={MAX_PROPUESTAS} />}
      <div className="mb-3">
        <PersonaFilter equipo={miembros} yo={yo?.id ?? null} activo={de} ruta={base} query={filtro === "todos" ? {} : { estado: filtro }} />
      </div>
      <nav className="mb-5 flex flex-wrap gap-2" aria-label="Filtrar por estado" data-tutorial="filtro-estado">
        {FILTROS.map(async ([k, label]) => {
          const n = k === "todos" ? (todos).length : (todos).filter((p) => clave(p) === k).length;
          return (
            <Link key={k} href={conDe(k === "todos" ? base : `${base}?estado=${k}`)} aria-current={k === filtro ? "page" : undefined} className={`btn btn-sm ${k === filtro ? "border-ink bg-ink text-white hover:bg-ink" : ""}`}>
              {label} ({n})
            </Link>
          );
        })}
      </nav>
      {posts.length === 0 ? (
        <Empty>
          {todos.length === 0 ? (de === "nadie" ? "No hay posts sin responsable." : de !== null ? "No hay posts de esa persona." : "Todavía no hay posts. Ve a Topics, agrega un tema y genera sus posts.") : "No hay posts con ese estado."}
        </Empty>
      ) : (
        <Seleccion slug={b.slug} equipo={miembros} yo={yo?.id ?? null} filas={posts.map((p) => ({ id: p.id, titulo: p.titulo, borrador: p.estado === "borrador" || p.estado === "fallido" }))}>
          <div className="space-y-3">
            {posts.map((p) => (
              <div key={p.id} className="flex items-start gap-3">
                <Casilla id={p.id} titulo={p.titulo} />
                <div className="min-w-0 flex-1">
                  <PostCard slug={b.slug} post={p} aviso={avisoDePost(p, conexiones, b)} resultado={resultados.get(p.id)}>
                    {p.estado === "aprobado" && publicable(conexiones, p.red) && (
                      <PublicarAhora
                        id={p.id}
                        action={publicarAhora.bind(null, b.slug, p.id)}
                        red={REDES[p.red]}
                        cuenta={cuentaPara(conexiones, p.red)}
                        titulo={p.titulo}
                        agendado={p.fecha ? `${fechaLarga(p.fecha)}${p.hora ? `, ${p.hora}` : ""}` : null}
                        lleva={p.responsable_id && p.responsable_id !== yo?.id ? (p.responsable_nombre ?? null) : null}
                        className="btn btn-sm btn-primary"
                      />
                    )}
                    {p.estado === "publicado" && conGestion(p.red) && (p.externo_id || p.enlace) && cuentaPara(conexiones, p.red) && (
                      <BorrarDeRed id={p.id} action={borrarDeRed.bind(null, b.slug, p.id)} red={REDES[p.red]} cuenta={cuentaPara(conexiones, p.red)} titulo={p.titulo} className="btn btn-sm" />
                    )}
                  </PostCard>
                </div>
              </div>
            ))}
          </div>
        </Seleccion>
      )}
    </>
  );
}

export default function Page(props: PageProps<"/marcas/[slug]/posts">) {
  return (
    <Suspense fallback={<EsqueletoPosts />}>
      <Contenido {...props} />
    </Suspense>
  );
}
