import Link from "next/link";
import type { ReactNode } from "react";
import { estadoDe, type Post } from "@/lib/posts";
import { fechaLarga } from "@/lib/fechas";
import { revisionDe } from "@/lib/revision";
import { Badge, RedChip } from "./ui";
import { Avatar } from "./persona";

export const miniatura = (p: Pick<Post, "id" | "actualizado_en">, n = 1, w?: 160 | 240 | 480 | 720) => `/api/archivo/posts/${p.id}/${n}.jpg?v=${encodeURIComponent(p.actualizado_en)}${w ? `&w=${w}` : ""}`;

/** Fila de un post: miniatura, red, estado, fecha y acciones. */
export function PostCard({ slug, post, children }: { slug: string; post: Post; children?: ReactNode }) {
  const e = estadoDe(post);
  const rev = revisionDe(post.revision_json);
  const graves = rev?.observaciones.filter((o) => o.gravedad === "grave").length ?? 0;
  return (
    <div className="card flex flex-wrap items-start gap-4 p-4">
      <Link href={`/marcas/${slug}/posts/${post.id}`} className="block h-[100px] w-20 shrink-0 overflow-hidden rounded-lg border border-line bg-[#f1efe8]" aria-label={`Abrir post: ${post.titulo}`}>
        {post.imagenes > 0 && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={miniatura(post, 1, 240)} alt="" className="h-full w-full object-cover" loading="lazy" />
        )}
      </Link>
      <div className="min-w-0 flex-1 basis-64">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <RedChip red={post.red} />
          <Badge tone={e.tone}>{e.label}</Badge>
          {rev && !rev.error && post.estado !== "publicado" && <Badge tone={graves ? "bad" : rev.calificacion >= 8 ? "ok" : "warn"}>Calidad {rev.calificacion}/10{graves ? ` · ${graves} grave(s)` : ""}</Badge>}
          {post.responsable_nombre ? (
            <span className="inline-flex items-center" title={`Lo lleva ${post.responsable_nombre}${post.asignado_id ? "" : " (sin asignar)"}`} data-tutorial="post-responsable">
              <Avatar nombre={post.responsable_nombre} foto={post.responsable_foto} size={18} className={post.asignado_id ? "" : "opacity-70"} />
            </span>
          ) : null}
          {post.aprobador_nombre && post.aprobado_por_id !== post.responsable_id ? (
            <span className="inline-flex items-center gap-1 text-xs text-ink-2" title={`Aprobó ${post.aprobador_nombre}`}>
              <Avatar nombre={post.aprobador_nombre} foto={post.aprobador_foto} tipo={post.aprobador_tipo ?? undefined} size={18} />
            </span>
          ) : null}
          <span className="text-xs text-ink-2">{post.fecha ? `${fechaLarga(post.fecha)}${post.hora ? `, ${post.hora}` : ""}` : "Sin fecha"}</span>
        </div>
        <Link href={`/marcas/${slug}/posts/${post.id}`} className="font-medium hover:underline">{post.titulo || "Sin título"}</Link>
        {post.error ? <p className="mt-1 text-sm text-bad">{post.error}</p> : <p className="mt-1 line-clamp-2 text-sm text-ink-2">{post.copy}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
