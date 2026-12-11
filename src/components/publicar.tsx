"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { FormState } from "@/app/actions";
import { Cuadro } from "./cuadro";
import { avisarTarea } from "./tareas";

type Resultado = { ok: true; enlace: string | null } | { ok: false; error: string };

/**
 * "Publicar ahora": abre un cuadro que dice en qué red y con qué cuenta sale, que es público de inmediato y que,
 * si estaba agendado, ya no saldrá a su hora. Mientras publica dice "Publicando…" y al terminar muestra el enlace
 * a la publicación o el error real. La página se refresca al cerrar el cuadro.
 */
export function PublicarAhora({
  id,
  action,
  red,
  cuenta,
  titulo,
  agendado,
  lleva,
  label = "Publicar ahora",
  className = "btn btn-primary",
}: {
  id: number;
  action: () => Promise<FormState>;
  /** Nombre de la red ("Facebook"). */
  red: string;
  /** Página o cuenta con que sale. */
  cuenta: string | null;
  titulo: string;
  agendado: string | null;
  /** Si el post lo lleva otra persona, su nombre. */
  lleva: string | null;
  label?: string;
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
  const publicar = () =>
    empezar(async () => {
      try {
        const r = await action();
        avisarTarea();
        setRes(r?.error ? { ok: false, error: r.error } : { ok: true, enlace: r?.enlace?.href ?? null });
      } catch (e) {
        setRes({ ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    });

  const dlg = `publicar-${id}`;
  return (
    <>
      <button type="button" className={className} onClick={() => setAbierto(true)} disabled={pendiente}>
        {pendiente ? "Publicando…" : label}
      </button>
      <Cuadro
        id={dlg}
        abierto={abierto}
        alCerrar={cerrar}
        bloqueado={pendiente}
        titulo={res ? (res.ok ? `Publicado en ${red}` : "No se pudo publicar") : `¿Publicar ahora en ${red}?`}
        acciones={
          res ? (
            <>
              {res.ok && res.enlace && <a href={res.enlace} target="_blank" rel="noreferrer noopener" className="btn btn-primary">Ver publicación</a>}
              <button type="button" className="btn" onClick={cerrar}>Cerrar</button>
            </>
          ) : (
            <>
              <button type="button" className="btn" onClick={cerrar} disabled={pendiente}>Cancelar</button>
              <button type="button" className="btn btn-primary" onClick={publicar} disabled={pendiente} aria-busy={pendiente}>
                {pendiente ? "Publicando…" : "Publicar ahora"}
              </button>
            </>
          )
        }
      >
        {res ? (
          res.ok ? (
            <p className="mt-2 text-sm text-ok" role="status">“{titulo || "Sin título"}” ya está publicado{cuenta ? ` como ${cuenta}` : ""}.{res.enlace ? "" : " La red no devolvió el enlace."}</p>
          ) : (
            <p className="mt-2 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad" role="alert">{res.error}</p>
          )
        ) : (
          <>
            <p className="mt-2 text-sm text-ink-2">
              Se publicará ahora en {red}{cuenta ? <> como <span className="font-medium text-ink">{cuenta}</span></> : null}. Saldrá público de inmediato y no se puede deshacer desde Marketor.
              {agendado ? ` Si estaba agendado (${agendado}), ya no se publicará a su hora.` : " Si estaba agendado, ya no se publicará a su hora."}
            </p>
            <p className="mt-3 text-sm font-medium">{titulo || "Sin título"}</p>
            {lleva && <p className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">Lo lleva {lleva}. Avísale antes de publicarlo.</p>}
          </>
        )}
      </Cuadro>
    </>
  );
}
