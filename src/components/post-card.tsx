import Link from "next/link";
import type { ReactNode } from "react";
import { estadoDe, type Post } from "@/lib/posts";
import { fechaLarga } from "@/lib/fechas";
import { revisionDe } from "@/lib/revision";
import { Badge, RedChip } from "./ui";
import { Avatar } from "./persona";
import type { AvisoPublicacion } from "@/lib/cuentas";
import { lineaCorta, type Cifras } from "@/lib/lectura";

export const miniatura = (p: Pick<Post, "id" | "actualizado_en">, n = 1, w?: 160 | 240 | 480 | 720) => `/api/archivo/posts/${p.id}/${n}.jpg?v=${encodeURIComponent(p.actualizado_en)}${w ? `&w=${w}` : ""}`;

/** "No se publicará solo: …" con el enlace a donde se arregla. */
export function AvisoNoSale({ aviso, className = "", grande }: { aviso: AvisoPublicacion | null | undefined; className?: string; grande?: boolean }) {
  if (!aviso) return null;
  return (
    <p className={`${grande ? "rounded-xl px-4 py-3" : "rounded-lg px-3 py-2"} bg-warn-soft text-sm text-warn ${className}`} data-aviso-publicacion>
      {aviso.texto}
      {aviso.enlace && <> <Link href={aviso.enlace.href} className="font-medium underline underline-offset-4">{aviso.enlace.label}</Link></>}
    </p>
  );
}

/**
 * Fila de un post: miniatura, red, estado, fecha y acciones. Con `aviso`, por qué no saldrá solo; con `resultado`
 * (publicados), la línea corta de reacciones, comentarios y alcance.
 */
export function PostCard({ slug, post, children, aviso, resultado }: { slug: string; post: Post; children?: ReactNode; aviso?: AvisoPublicacion | null; resultado?: Cifras | null }) {
  const linea = post.estado === "publicado" && resultado ? lineaCorta(resultado) : "";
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
            <span className="inline-flex items-center" title={`Lo lleva ${post.responsable_nombre}`} data-tutorial="post-responsable">
              <Avatar nombre={post.responsable_nombre} foto={post.responsable_foto} size={18} />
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
        {linea && <p className="mt-1 text-xs text-ink-2" data-resultado-corto>{linea}</p>}
        <AvisoNoSale aviso={aviso} className="mt-2" />
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
