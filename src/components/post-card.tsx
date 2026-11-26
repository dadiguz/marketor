import Link from "next/link";
import type { ReactNode } from "react";
import { estadoDe, type Post } from "@/lib/posts";
import { fechaLarga } from "@/lib/fechas";
import { Badge, RedChip } from "./ui";

export const miniatura = (p: Pick<Post, "id" | "actualizado_en">, n = 1) => `/api/archivo/posts/${p.id}/${n}.jpg?v=${encodeURIComponent(p.actualizado_en)}`;

/** Fila de un post: miniatura, red, estado, fecha y acciones. */
export function PostCard({ slug, post, children }: { slug: string; post: Post; children?: ReactNode }) {
  const e = estadoDe(post);
  return (
    <div className="card flex flex-wrap items-start gap-4 p-4">
      <Link href={`/marcas/${slug}/posts/${post.id}`} className="block h-[100px] w-20 shrink-0 overflow-hidden rounded-lg border border-line bg-[#f1efe8]" aria-label={`Abrir post: ${post.titulo}`}>
        {post.imagenes > 0 && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={miniatura(post)} alt="" className="h-full w-full object-cover" loading="lazy" />
        )}
      </Link>
      <div className="min-w-0 flex-1 basis-64">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <RedChip red={post.red} />
          <Badge tone={e.tone}>{e.label}</Badge>
          <span className="text-xs text-ink-2">{post.fecha ? `${fechaLarga(post.fecha)}${post.hora ? `, ${post.hora}` : ""}` : "Sin fecha"}</span>
        </div>
        <Link href={`/marcas/${slug}/posts/${post.id}`} className="font-medium hover:underline">{post.titulo || "Sin título"}</Link>
        {post.error ? <p className="mt-1 text-sm text-bad">{post.error}</p> : <p className="mt-1 line-clamp-2 text-sm text-ink-2">{post.copy}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
