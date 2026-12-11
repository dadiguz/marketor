"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { FormState } from "@/app/actions";
import { Cuadro } from "./cuadro";
import { avisarTarea } from "./tareas";

type Resultado = { ok: true; mensaje: string } | { ok: false; error: string };

/**
 * "Borrar de {Red}": abre el cuadro común con la advertencia (se pierden reacciones y comentarios, no se deshace, el
 * post vuelve a borrador). Mientras borra dice "Borrando…"; al terminar muestra el resultado o el error real de la red,
 * y la página se refresca al cerrar el cuadro.
 */
export function BorrarDeRed({
  id,
  action,
  red,
  cuenta,
  titulo,
  className = "btn",
}: {
  id: number;
  action: () => Promise<FormState>;
  /** Nombre de la red ("Facebook"). */
  red: string;
  /** Página o cuenta donde está publicado. */
  cuenta: string | null;
  titulo: string;
  className?: string;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [pendiente, empezar] = useTransition();
  const [res, setRes] = useState<Resultado | null>(null);

  const cerrar = () => {
    if (pendiente) return;
    setAbierto(false);
    if (res) {
      setRes(null);
      router.refresh();
    }
  };
  const borrar = () =>
    empezar(async () => {
      try {
        const r = await action();
        avisarTarea();
        setRes(r?.error ? { ok: false, error: r.error } : { ok: true, mensaje: r?.message ?? `Borrado de ${red}.` });
      } catch (e) {
        setRes({ ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    });

  return (
    <>
      <button type="button" className={className} onClick={() => setAbierto(true)} disabled={pendiente}>
        {pendiente ? "Borrando…" : `Borrar de ${red}`}
      </button>
      <Cuadro
        id={`borrar-red-${id}`}
        abierto={abierto}
        alCerrar={cerrar}
        bloqueado={pendiente}
        titulo={res ? (res.ok ? `Borrado de ${red}` : "No se pudo borrar") : `¿Borrar de ${red}?`}
        acciones={
          res ? (
            <button type="button" className="btn" onClick={cerrar}>Cerrar</button>
          ) : (
            <>
              <button type="button" className="btn" onClick={cerrar} disabled={pendiente}>Cancelar</button>
              <button type="button" className="btn btn-danger" onClick={borrar} disabled={pendiente} aria-busy={pendiente}>
                {pendiente ? "Borrando…" : `Borrar de ${red}`}
              </button>
            </>
          )
        }
      >
        {res ? (
          res.ok ? (
            <p className="mt-2 text-sm text-ok" role="status">{res.mensaje}</p>
          ) : (
            <p className="mt-2 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad" role="alert">{res.error}</p>
          )
        ) : (
          <>
            <p className="mt-2 text-sm text-ink-2">
              Se borrará de {red}{cuenta ? <> (<span className="font-medium text-ink">{cuenta}</span>)</> : null}. Se pierden sus reacciones y comentarios y no se puede deshacer. En Marketor el post vuelve a borrador para que puedas reusarlo.
            </p>
            <p className="mt-3 text-sm font-medium">{titulo || "Sin título"}</p>
          </>
        )}
      </Cuadro>
    </>
  );
}
