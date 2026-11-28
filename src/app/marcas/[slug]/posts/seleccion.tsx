"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { eliminarPosts } from "@/app/actions";
import { toast } from "@/components/toaster";

type Fila = { id: number; titulo: string; borrador: boolean };
type Ctx = { elegidos: Set<number>; alternar: (id: number) => void };
const Contexto = createContext<Ctx | null>(null);

/** Casilla a la izquierda de un post. */
export function Casilla({ id, titulo }: { id: number; titulo: string }) {
  const c = useContext(Contexto);
  if (!c) return null;
  return (
    <input
      type="checkbox"
      className="mt-10 h-4 w-4 shrink-0 accent-[var(--accent)]"
      checked={c.elegidos.has(id)}
      onChange={() => c.alternar(id)}
      aria-label={`Seleccionar post: ${titulo || "Sin título"}`}
    />
  );
}

/**
 * Selección de posts para borrarlos juntos. Los borradores (y los que fallaron) se borran sin preguntar;
 * si la selección incluye posts aprobados, agendados o publicados, se pide confirmación en un cuadro.
 */
export function Seleccion({ slug, filas, children }: { slug: string; filas: Fila[]; children: ReactNode }) {
  const [elegidos, setElegidos] = useState<Set<number>>(new Set());
  const [pendiente, empezar] = useTransition();
  const cuadro = useRef<HTMLDialogElement>(null);
  const visibles = useMemo(() => new Set(filas.map((f) => f.id)), [filas]);
  // Al cambiar de filtro o borrar, solo sigue elegido lo que sigue en la lista.
  const activos = useMemo(() => new Set([...elegidos].filter((id) => visibles.has(id))), [elegidos, visibles]);
  const ctx = useMemo<Ctx>(
    () => ({
      elegidos: activos,
      alternar: (id) =>
        setElegidos((xs) => {
          const n = new Set(xs);
          if (n.has(id)) n.delete(id);
          else n.add(id);
          return n;
        }),
    }),
    [activos],
  );
  const todos = filas.length > 0 && activos.size === filas.length;
  const delicados = filas.filter((f) => activos.has(f.id) && !f.borrador);

  useEffect(() => {
    if (!activos.size) cuadro.current?.close();
  }, [activos.size]);

  const borrar = () => {
    cuadro.current?.close();
    empezar(async () => {
      const r = await eliminarPosts(slug, [...activos]);
      if (r?.error) toast(r.error, "error");
      else if (r?.message) toast(r.message);
      setElegidos(new Set());
    });
  };

  return (
    <Contexto.Provider value={ctx}>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={todos} onChange={() => setElegidos(todos ? new Set() : new Set(filas.map((f) => f.id)))} />
          Seleccionar todos ({filas.length})
        </label>
        {activos.size > 0 && (
          <>
            <span className="text-ink-2">{activos.size} seleccionado(s)</span>
            <button type="button" className="btn btn-sm btn-primary" disabled={pendiente} onClick={() => (delicados.length ? cuadro.current?.showModal() : borrar())}>
              {pendiente ? "Eliminando…" : `Eliminar seleccionados (${activos.size})`}
            </button>
            <button type="button" className="btn btn-sm btn-quiet" disabled={pendiente} onClick={() => setElegidos(new Set())}>Quitar selección</button>
          </>
        )}
      </div>
      {children}
      <dialog ref={cuadro} className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-6 text-ink shadow-xl backdrop:bg-black/40" aria-labelledby="titulo-borrar">
        <h2 id="titulo-borrar" className="font-serif text-xl">¿Eliminar {activos.size} post(s)?</h2>
        <p className="mt-2 text-sm text-ink-2">
          {delicados.length} de ellos no {delicados.length === 1 ? "es borrador" : "son borradores"}: {delicados.length === 1 ? "está aprobado, agendado o publicado" : "están aprobados, agendados o publicados"}. Se borran de Marketor con sus imágenes y no se puede deshacer. Lo ya publicado en la red social no se toca.
        </p>
        <ul className="mt-3 max-h-40 list-disc space-y-1 overflow-y-auto pl-5 text-sm">
          {delicados.map((f) => <li key={f.id}>{f.titulo || "Sin título"}</li>)}
        </ul>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn" onClick={() => cuadro.current?.close()}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={borrar}>Sí, eliminar {activos.size}</button>
        </div>
      </dialog>
    </Contexto.Provider>
  );
}
