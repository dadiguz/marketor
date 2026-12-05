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
  const todos = await listarPosts(b.id);
  const clave = (p: (typeof todos)[number]) => {
    const k = estadoDe(p).clave;
    return k === "aprobado" ? "agendado" : k === "generando" ? "borrador" : k;
  };
  const posts = filtro === "todos" ? todos : (todos).filter((p) => clave(p) === filtro);
  const redes = (await redesDe(b.id)).filter((r) => r.activa).map((r) => ({ red: r.red, nombre: REDES[r.red] }));
  const base = `/marcas/${b.slug}/posts`;

  return (
    <>
      {(todos).some((p) => p.estado === "generando") && <AutoRefresh seconds={4} />}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle sub="Aquí se revisan, se aprueban y se les pone fecha.">Posts</PageTitle>
        {redes.length > 0 && <PostEnBlanco slug={b.slug} redes={redes} />}
      </div>
      {redes.length > 0 && <ProponerPosts slug={b.slug} redes={redes} max={MAX_PROPUESTAS} />}
      <nav className="mb-5 flex flex-wrap gap-2" aria-label="Filtrar por estado">
        {FILTROS.map(async ([k, label]) => {
          const n = k === "todos" ? (todos).length : (todos).filter((p) => clave(p) === k).length;
          return (
            <Link key={k} href={k === "todos" ? base : `${base}?estado=${k}`} aria-current={k === filtro ? "page" : undefined} className={`btn btn-sm ${k === filtro ? "border-ink bg-ink text-white hover:bg-ink" : ""}`}>
              {label} ({n})
            </Link>
          );
        })}
      </nav>
      {posts.length === 0 ? (
        <Empty>
          {(todos).length === 0 ? "Todavía no hay posts. Ve a Topics, agrega un tema y genera sus posts." : "No hay posts con ese estado."}
        </Empty>
      ) : (
        <Seleccion slug={b.slug} filas={posts.map((p) => ({ id: p.id, titulo: p.titulo, borrador: p.estado === "borrador" || p.estado === "fallido" }))}>
          <div className="space-y-3">
            {posts.map((p) => (
              <div key={p.id} className="flex items-start gap-3">
                <Casilla id={p.id} titulo={p.titulo} />
                <div className="min-w-0 flex-1"><PostCard slug={b.slug} post={p} /></div>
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
    <Suspense fallback={<p className="text-sm text-ink-3">Cargando…</p>}>
      <Contenido {...props} />
    </Suspense>
  );
}
