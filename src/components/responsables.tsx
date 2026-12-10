"use client";

import { useTransition } from "react";
import { Bot } from "lucide-react";
import type { FormState } from "@/app/actions";
import type { Miembro } from "@/lib/responsables";
import { Avatar } from "./persona";
import { ActionButton } from "./client";
import { toast } from "./toaster";

type Responsable = { id: number; nombre: string; foto?: string | null } | null;

/**
 * Quién lleva algo: un selector con las personas del equipo. "Sin asignar" dice de quién lo hereda
 * (el responsable de la marca, quien la creó o quien lo pidió).
 */
export function ResponsableSelect({
  equipo,
  asignado,
  heredado,
  action,
  label = "Responsable",
  sinAsignar = "Sin asignar",
}: {
  equipo: Miembro[];
  /** Persona asignada (sin herencia). */
  asignado: number | null;
  /** Quién lo tiene si no hay asignado. */
  heredado?: Responsable;
  action: (usuarioId: number | null) => Promise<FormState>;
  label?: string;
  sinAsignar?: string;
}) {
  const [pendiente, empezar] = useTransition();
  const actual = equipo.find((p) => p.id === asignado) ?? (asignado === null ? heredado : null);
  return (
    <label className="inline-flex items-center gap-2 text-sm" data-tutorial="responsable">
      <span className="whitespace-nowrap text-ink-2">{label}</span>
      {actual ? <Avatar nombre={actual.nombre} foto={actual.foto} size={22} className={asignado === null ? "opacity-70" : ""} /> : null}
      <select
        className="input w-auto py-1 pr-8 text-sm"
        value={asignado ?? ""}
        disabled={pendiente}
        onChange={(e) => {
          const v = e.target.value ? Number(e.target.value) : null;
          empezar(async () => {
            const r = await action(v);
            if (r?.error) toast(r.error, "error");
            else if (r?.message) toast(r.message);
          });
        }}
      >
        <option value="">{heredado && asignado === null ? `${sinAsignar} (lo lleva ${heredado.nombre})` : sinAsignar}</option>
        {equipo.map((p) => (
          <option key={p.id} value={p.id}>{p.nombre}</option>
        ))}
      </select>
    </label>
  );
}

/** Banda "Lo lleva Ana" con "Tomarlo", cuando lo que se ve lo tiene otra persona. */
export function LoLleva({ responsable, yo, heredado, tomar, que = "esto" }: { responsable: Responsable; yo: number | null; heredado?: boolean; tomar: () => Promise<FormState>; que?: string }) {
  if (!responsable || yo === null || responsable.id === yo) return null;
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm" data-tutorial="lo-lleva">
      <Avatar nombre={responsable.nombre} foto={responsable.foto} size={24} />
      <p className="min-w-0 flex-1">
        Lo lleva <span className="font-medium">{responsable.nombre}</span>
        {heredado ? <span className="text-ink-2"> (sin asignar: le toca por la marca o porque lo pidió)</span> : null}. Avísale antes de cambiar {que}.
      </p>
      <ActionButton action={tomar} className="btn btn-sm" pendingLabel="Tomando…">Tomarlo</ActionButton>
    </div>
  );
}

/** "Claude está trabajando esto para Ana": mientras corre un trabajo sobre lo que se ve. */
export function AvisoTrabajo({ tarea, detalle }: { tarea: { titulo: string; persona: string | null } | null; detalle?: string }) {
  if (!tarea) return null;
  return (
    <p className="mb-6 flex items-start gap-2 rounded-xl bg-accent-soft px-4 py-3 text-sm text-accent" data-tutorial="claude-trabajando" role="status">
      <Bot size={18} strokeWidth={1.8} className="mt-px shrink-0" aria-hidden />
      <span>
        Claude está trabajando esto{tarea.persona ? <> para <span className="font-medium">{tarea.persona}</span></> : null} ({tarea.titulo}).{detalle ? ` ${detalle}` : ""}
      </span>
    </p>
  );
}
