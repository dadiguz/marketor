"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { FormState } from "@/app/actions";
import type { Resultado } from "@/lib/resultados";
import { cifra } from "@/lib/lectura";
import Link from "next/link";
import { toast } from "./toaster";
import { Skeleton } from "./skeleton";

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

/** Cifras que cada red debería dar; las que llegan vacías se explican en palabras. */
const ESPERADAS: Record<string, (keyof Resultado)[]> = {
  facebook: ["alcance", "vistas", "clics"],
  instagram: ["alcance", "vistas", "guardados", "compartidos", "interacciones"],
  linkedin: ["alcance", "vistas", "clics"],
};
const NOMBRE = Object.fromEntries(ETIQUETAS.map(([k, l]) => [k, l.toLowerCase()])) as Record<string, string>;
/** ["alcance", "vistas", "clics"] → "alcance, vistas ni clics" */
const niLista = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} ni ${xs[xs.length - 1]}`);
/** El aviso técnico de Meta cuando el token no trae el permiso de estadísticas. */
const PERMISO = /read_insights|instagram_manage_insights/;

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
  clave,
  actualizar,
  alAbrir,
}: {
  resultado: Resultado | null;
  /** Nombre de la red ("Instagram"). */
  red: string;
  /** La red ("instagram"), para saber qué cifras debería dar. */
  clave: string;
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
  // Lo que falta, en palabras para personas; los nombres técnicos de la red quedan en el title.
  const sinPermiso = !!resultado?.avisos.some((a) => PERMISO.test(a));
  const avisos = resultado?.avisos.filter((a) => !PERMISO.test(a)) ?? [];
  const faltan = resultado?.leido_en ? (ESPERADAS[clave] ?? []).filter((k) => typeof resultado[k] !== "number").map((k) => NOMBRE[k]) : [];
  const tecnico = resultado?.omitidas.length ? `${red} no dio: ${resultado.omitidas.join(", ")}` : undefined;
  const permiso = clave === "instagram" ? "instagram_manage_insights" : "read_insights";
  const yLista = faltan.join(", ").replace(/, ([^,]*)$/, " y $1");
  const necesitan = faltan.length ? `${yLista[0].toUpperCase()}${yLista.slice(1)} ${faltan.length === 1 ? "necesita" : "necesitan"}` : "Las estadísticas necesitan";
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
        pendiente ? (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-busy="true" role="status">
            <span className="sr-only">Leyendo las cifras en {red}…</span>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="rounded-xl border border-line px-3 py-2.5" aria-hidden>
                <Skeleton className="h-3 w-16" />
                <Skeleton className="mt-2 h-7 w-12" />
              </div>
            ))}
          </div>
        ) : (
          !resultado?.avisos.length && <p className="mt-2 text-sm text-ink-2">Todavía no hay cifras.</p>
        )
      )}
      {sinPermiso && (
        <p className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn" title={tecnico}>
          {necesitan} el permiso de estadísticas ({permiso}).{" "}
          Reconecta la cuenta en <Link href="/cuentas" className="font-medium underline underline-offset-4">Cuentas</Link> pidiéndolo.
        </p>
      )}
      {avisos.map((a) => (
        <p key={a} className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{a}</p>
      ))}
      {resultado?.error && <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">No se pudo leer{resultado.leido_en ? " de nuevo (son las cifras anteriores)" : ""}: {resultado.error}</p>}
      {!sinPermiso && !avisos.length && faltan.length > 0 && cifras.length > 0 && (
        <p className="mt-3 text-xs text-ink-3" title={tecnico}>{red} todavía no da {niLista(faltan)} de este post.</p>
      )}
    </section>
  );
}
