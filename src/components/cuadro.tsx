"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Cuadro de confirmación propio (un <dialog> modal), en lugar de window.confirm: se puede leer con calma,
 * tiene texto con formato y botones con nombre. Se cierra con Esc o con los botones que pase quien lo usa.
 */
export function Cuadro({
  abierto,
  alCerrar,
  titulo,
  children,
  acciones,
  id,
  bloqueado,
}: {
  abierto: boolean;
  /** Se llama al cerrarse por cualquier vía (Esc incluido). */
  alCerrar: () => void;
  titulo: ReactNode;
  children?: ReactNode;
  acciones: ReactNode;
  id: string;
  /** Mientras algo está en curso, Esc no lo cierra. */
  bloqueado?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);
  return (
    <dialog
      ref={ref}
      onClose={alCerrar}
      onCancel={(e) => {
        if (bloqueado) e.preventDefault();
      }}
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-6 text-left text-ink shadow-xl backdrop:bg-black/40"
      aria-labelledby={`${id}-titulo`}
    >
      <h2 id={`${id}-titulo`} className="font-serif text-xl">{titulo}</h2>
      {children}
      <div className="mt-5 flex flex-wrap justify-end gap-2">{acciones}</div>
    </dialog>
  );
}
