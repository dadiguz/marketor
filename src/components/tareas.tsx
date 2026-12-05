"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, LoaderCircle, TriangleAlert, X } from "lucide-react";

type Tarea = { id: number; titulo: string; estado: "corriendo" | "lista" | "fallida"; mensaje: string; enlace: string };

/** Pide revisar los trabajos ya, sin esperar al siguiente ciclo (al empezar uno nuevo). */
export const avisarTarea = () => window.dispatchEvent(new Event("tareas"));

/**
 * Aviso flotante con los trabajos en segundo plano. Está en todas las pantallas: un trabajo sigue
 * visible aunque la persona navegue, y se queda hasta que termina y alguien lo cierra.
 */
export function Tareas() {
  const [tareas, setTareas] = useState<Tarea[]>([]);
  const corriendo = useRef(new Set<number>());
  const router = useRouter();

  useEffect(() => {
    let vivo = true;
    const leer = async () => {
      try {
        const res = await fetch("/api/tareas", { cache: "no-store" });
        if (!res.ok || !vivo) return;
        const lista = (await res.json()) as Tarea[];
        // Cuando algo termina, la pantalla se refresca para mostrar el resultado.
        if (lista.some((t) => t.estado !== "corriendo" && corriendo.current.has(t.id))) router.refresh();
        corriendo.current = new Set(lista.filter((t) => t.estado === "corriendo").map((t) => t.id));
        setTareas(lista);
      } catch {
        /* la app se está reiniciando: se reintenta en el siguiente ciclo */
      }
    };
    const tic = () => void leer();
    tic();
    const reloj = setInterval(tic, 3000);
    window.addEventListener("tareas", tic);
    return () => {
      vivo = false;
      clearInterval(reloj);
      window.removeEventListener("tareas", tic);
    };
  }, [router]);

  const cerrar = async (id: number) => {
    setTareas((xs) => xs.filter((t) => t.id !== id));
    await fetch("/api/tareas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => {});
  };

  if (!tareas.length) return null;
  return (
    <aside className="fixed bottom-4 right-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2" aria-label="Trabajos en segundo plano" role="status" aria-live="polite">
      {tareas.map((t) => (
        <div key={t.id} className="flex items-start gap-3 rounded-xl border border-line bg-surface p-3.5 text-sm shadow-[0_10px_30px_rgba(0,0,0,.12)]">
          <span className="mt-0.5 shrink-0">
            {t.estado === "corriendo" ? <LoaderCircle size={18} className="animate-spin text-accent" aria-hidden /> : t.estado === "lista" ? <Check size={18} className="text-ok" aria-hidden /> : <TriangleAlert size={18} className="text-bad" aria-hidden />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-medium">{t.titulo}</p>
            <p className={`mt-0.5 ${t.estado === "fallida" ? "text-bad" : "text-ink-2"}`}>
              {t.estado === "corriendo" ? "En curso. Puedes seguir en otra pantalla." : t.estado === "fallida" ? `No se pudo: ${t.mensaje}` : t.mensaje}
            </p>
            {t.estado !== "corriendo" && (
              <div className="mt-2 flex flex-wrap gap-2">
                {t.enlace && t.estado === "lista" && <Link href={t.enlace} onClick={() => void cerrar(t.id)} className="btn btn-sm btn-primary">Ver resultado</Link>}
                <button type="button" className="btn btn-sm" onClick={() => void cerrar(t.id)}>Cerrar aviso</button>
              </div>
            )}
          </div>
          {t.estado !== "corriendo" && (
            <button type="button" onClick={() => void cerrar(t.id)} className="shrink-0 rounded-md p-1 opacity-60 hover:bg-black/5 hover:opacity-100" aria-label={`Cerrar aviso: ${t.titulo}`}>
              <X size={14} strokeWidth={2} />
            </button>
          )}
        </div>
      ))}
    </aside>
  );
}
