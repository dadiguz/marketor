import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Info } from "./info";

export function PageTitle({ children, sub, info }: { children: ReactNode; sub?: ReactNode; info?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="flex items-center gap-2 font-serif text-4xl leading-tight tracking-tight">
        <span>{children}</span>
        {info && <Info className="mt-1">{info}</Info>}
      </h1>
      {sub && <div className="mt-2 max-w-2xl text-ink-2">{sub}</div>}
    </div>
  );
}

export function Section({ title, children, aside, id, info, tutorial }: { title: ReactNode; children: ReactNode; aside?: ReactNode; id?: string; info?: ReactNode; tutorial?: string }) {
  return (
    <section id={id} className="mb-10 scroll-mt-6" data-tutorial={tutorial}>
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="flex items-center gap-1.5 text-sm font-medium uppercase tracking-wider text-ink-2">
          {title}
          {info && <Info>{info}</Info>}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Fold({ title, children, open }: { title: ReactNode; children: ReactNode; open?: boolean }) {
  return (
    <details className="group border-t border-line py-3" open={open}>
      <summary className="flex items-center justify-between text-sm text-ink-2 hover:text-ink">
        <span>{title}</span>
        <ChevronRight size={16} strokeWidth={1.7} className="text-ink-3 transition group-open:rotate-90" aria-hidden />
      </summary>
      <div className="pt-3">{children}</div>
    </details>
  );
}

const TONES = {
  neutral: "bg-[#f1efe8] text-ink-2",
  ok: "bg-ok-soft text-ok",
  bad: "bg-bad-soft text-bad",
  warn: "bg-warn-soft text-warn",
  accent: "bg-accent-soft text-accent",
} as const;
export type Tone = keyof typeof TONES;

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  // Una etiqueta larga se corta con puntos suspensivos en vez de salirse de su tarjeta.
  return <span className={`inline-block max-w-full truncate rounded-full px-2 py-0.5 align-middle text-xs font-medium ${TONES[tone]}`} title={typeof children === "string" ? children : undefined}>{children}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-line-strong px-5 py-8 text-center text-sm text-ink-2">{children}</p>;
}

/** Color de cada red, para distinguirlas en el calendario. Siempre va junto al nombre escrito. */
export const RED_COLOR: Record<string, { bg: string; fg: string }> = {
  linkedin: { bg: "#E1EAF5", fg: "#33568A" },
  instagram: { bg: "#F7E1E6", fg: "#9A3D55" },
  facebook: { bg: "#E3E6F5", fg: "#3B4A91" },
  x: { bg: "#E7E8EB", fg: "#4B5160" },
};
const RED_NOMBRE: Record<string, string> = { linkedin: "LinkedIn", instagram: "Instagram", facebook: "Facebook", x: "X" };

export function RedChip({ red }: { red: string }) {
  const s = RED_COLOR[red] ?? RED_COLOR.x;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium" style={{ background: s.bg, color: s.fg }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.fg }} aria-hidden="true" />
      {RED_NOMBRE[red] ?? red}
    </span>
  );
}

/** Esqueleto de una pantalla mientras llegan los datos: el título y unas tarjetas grises que laten. */
export function Esqueleto({ filas = 4 }: { filas?: number }) {
  return (
    <div aria-busy="true" aria-label="Cargando" className="animate-pulse">
      <div className="mb-8 h-10 w-64 rounded-lg bg-[#ebe8df]" />
      <div className="space-y-3">
        {Array.from({ length: filas }, (_, i) => (
          <div key={i} className="flex gap-4 rounded-2xl border border-line bg-surface p-4">
            <div className="h-[72px] w-14 shrink-0 rounded-lg bg-[#efece4]" />
            <div className="flex-1 space-y-2.5 py-1">
              <div className="h-3 w-1/3 rounded bg-[#efece4]" />
              <div className="h-4 w-2/3 rounded bg-[#ebe8df]" />
              <div className="h-3 w-1/2 rounded bg-[#efece4]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
