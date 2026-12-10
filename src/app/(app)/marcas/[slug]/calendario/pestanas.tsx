import Link from "next/link";

/** Pestañas del calendario: el mes y la semana propuesta que espera revisión. */
export function Pestanas({ base, propuesta, actual }: { base: string; propuesta: number | null; actual: "mes" | "propuesta" }) {
  const cls = (on: boolean) => `btn btn-sm ${on ? "border-ink bg-ink text-white hover:bg-ink" : ""}`;
  return (
    <nav className="mb-5 flex flex-wrap gap-2" aria-label="Vistas del calendario" data-tutorial="pestanas-calendario">
      <Link href={`${base}/calendario`} aria-current={actual === "mes" ? "page" : undefined} className={cls(actual === "mes")}>Calendario</Link>
      <Link href={`${base}/calendario/propuesta`} aria-current={actual === "propuesta" ? "page" : undefined} className={cls(actual === "propuesta")}>
        Propuesta de semana{propuesta !== null ? ` (${propuesta})` : ""}
      </Link>
    </nav>
  );
}
