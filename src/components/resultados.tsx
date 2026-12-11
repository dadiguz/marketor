"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { FormState } from "@/app/actions";
import type { Resultado } from "@/lib/resultados";
import { cifra } from "@/lib/lectura";
import { toast } from "./toaster";

const ETIQUETAS: [keyof Resultado, string][] = [
  ["reacciones", "Reacciones"],
  ["comentarios", "Comentarios"],
  ["compartidos", "Compartidos"],
  ["guardados", "Guardados"],
  ["alcance", "Alcance"],
  ["vistas", "Vistas"],
  ["clics", "Clics"],
  ["interacciones", "Interacciones"],
];

/** "2026-12-10 16:05:00" → "10/12/2026, 16:05" */
const cuando = (s: string) => {
  const [f, h] = s.split(" ");
  const [a, m, d] = f.split("-");
  return `${d}/${m}/${a}, ${h.slice(0, 5)}`;
};

/**
 * Tarjeta "Resultados" de un post publicado: las cifras de la última lectura y cuándo se leyó. Si la lectura tiene
 * más de una hora (o nunca se leyó), se pide otra al abrir; "Actualizar" la pide a mano.
 */
export function TarjetaResultados({
  resultado,
  red,
  actualizar,
  alAbrir,
}: {
  resultado: Resultado | null;
  /** Nombre de la red ("Instagram"). */
  red: string;
  actualizar: () => Promise<FormState>;
  /** Lee de nuevo solo si hace falta (más de una hora). */
  alAbrir: () => Promise<FormState>;
}) {
  const router = useRouter();
  const [pendiente, empezar] = useTransition();
  const pedido = useRef(false);
  const viejo = !resultado || resultado.viejo;

  useEffect(() => {
    if (!viejo || pedido.current) return;
    pedido.current = true;
    empezar(async () => {
      await alAbrir().catch(() => null);
      router.refresh();
    });
  }, [viejo, alAbrir, router]);

  const cifras = ETIQUETAS.filter(([k]) => typeof resultado?.[k] === "number");
  return (
    <section className="card mb-8 p-5" aria-label="Resultados" data-resultados>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-sm font-medium uppercase tracking-wider text-ink-2">Resultados</h2>
        {resultado?.leido_en && <span className="text-xs text-ink-2">Leído en {red} el {cuando(resultado.leido_en)}</span>}
        <button
          type="button"
          className="btn btn-sm"
          disabled={pendiente}
          onClick={() =>
            empezar(async () => {
              const r = await actualizar();
              if (r?.error) toast(r.error, "error");
              router.refresh();
            })
          }
        >
          {pendiente ? "Leyendo…" : "Actualizar"}
        </button>
      </div>
      {cifras.length > 0 ? (
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {cifras.map(([k, label]) => (
            <div key={k} className="rounded-xl border border-line px-3 py-2.5">
              <dt className="text-xs text-ink-2">{label}</dt>
              <dd className="font-serif text-2xl tabular-nums">{cifra(resultado![k] as number)}</dd>
            </div>
          ))}
        </dl>
      ) : (
        !resultado?.avisos.length && <p className="mt-2 text-sm text-ink-2">{pendiente ? `Leyendo las cifras en ${red}…` : "Todavía no hay cifras."}</p>
      )}
      {resultado?.avisos.map((a) => (
        <p key={a} className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{a}</p>
      ))}
      {resultado?.error && <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">No se pudo leer{resultado.leido_en ? " de nuevo (son las cifras anteriores)" : ""}: {resultado.error}</p>}
      {resultado && resultado.omitidas.length > 0 && cifras.length > 0 && (
        <p className="mt-3 text-xs text-ink-3">{red} no dio: {resultado.omitidas.join(", ")}.</p>
      )}
    </section>
  );
}
