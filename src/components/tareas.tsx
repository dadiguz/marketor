"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Minus, TriangleAlert, X } from "lucide-react";
import { Avatar } from "./persona";

type Tarea = { id: number; titulo: string; estado: "corriendo" | "lista" | "fallida"; mensaje: string; enlace: string; segundos: number; persona: string | null; foto: string | null; tipo: string | null };

/** Pide revisar los trabajos ya, sin esperar al siguiente ciclo (al empezar uno nuevo). */
export const avisarTarea = () => window.dispatchEvent(new Event("tareas"));

const duracion = (s: number) => (s < 60 ? `${Math.max(1, s)} s` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h`);
const CLAVE = "panel-trabajos";

type Caja = { left: number; top: number; right: number; bottom: number };
const choca = (a: Caja, b: Caja) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
/** Lugares del panel: el de siempre (abajo a la derecha) y, si tapa lo que resalta el tutorial, otra esquina. */
const LUGARES = ["abajo-der", "abajo-izq", "arriba-der", "arriba-izq"] as const;
type Lugar = (typeof LUGARES)[number] | "oculto";
const CLASE_LUGAR: Record<Lugar, string> = {
  "abajo-der": "bottom-4 right-4",
  "abajo-izq": "bottom-4 left-4",
  "arriba-der": "top-4 right-4",
  "arriba-izq": "top-4 left-4",
  oculto: "hidden",
};
/** Caja que ocuparía el panel en cada lugar (`ancho`×`alto`, a 16 px del borde). */
function cajaEn(l: (typeof LUGARES)[number], ancho: number, alto: number, vw: number, vh: number): Caja {
  const left = l.endsWith("der") ? vw - 16 - ancho : 16;
  const top = l.startsWith("abajo") ? vh - 16 - alto : 16;
  return { left, top, right: left + ancho, bottom: top + alto };
}

/**
 * Dónde va el panel mientras el tutorial resalta algo: abierto en su lugar si no lo tapa; si lo tapa, minimizado
 * en la primera esquina libre (u oculto si no hay). Cuando el tutorial resalta el propio panel, se queda.
 */
function useApartado(ancho: number, alto: number) {
  const [lugar, setLugar] = useState<Lugar | null>(null);
  useEffect(() => {
    const revisar = () => {
      const resalte = document.querySelector<HTMLElement>("[data-tutorial-resalte]");
      let nuevo: Lugar | null = null;
      if (resalte && !resalte.dataset.tutorialResalte?.includes('"trabajos"')) {
        const r = resalte.getBoundingClientRect();
        const caja = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        if (choca(cajaEn("abajo-der", Math.min(352, vw - 32), alto, vw, vh), caja))
          nuevo = LUGARES.slice(1).find((l) => !choca(cajaEn(l, ancho, 40, vw, vh), caja)) ?? "oculto";
      }
      setLugar((a) => (a === nuevo ? a : nuevo));
    };
    revisar();
    const reloj = setInterval(revisar, 400);
    window.addEventListener("resize", revisar);
    return () => {
      clearInterval(reloj);
      window.removeEventListener("resize", revisar);
    };
  }, [ancho, alto]);
  return lugar;
}

/**
 * Panel flotante con los trabajos en segundo plano, en todas las pantallas: un trabajo sigue a la
 * vista aunque cambies de pantalla, y se queda hasta que termina y lo cierras. Se puede minimizar.
 * Revisa cada 4 s mientras algo corre y cada 20 s si no; con la pestaña oculta no pregunta.
 */
export function Tareas() {
  const [tareas, setTareas] = useState<Tarea[]>([]);
  // El panel no se pinta hasta tener datos del servidor, así que leer la preferencia aquí no desajusta la hidratación.
  const [abierto, setAbierto] = useState(() => {
    try {
      return typeof window === "undefined" || localStorage.getItem(CLAVE) !== "0";
    } catch {
      return true;
    }
  });
  const corriendo = useRef(new Set<number>());
  const router = useRouter();
  // Alto del panel abierto (o de la píldora), para saber si taparía lo que resalta el tutorial.
  const panel = useRef<HTMLElement>(null);
  const [alto, setAlto] = useState(48);
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const medir = () => setAlto((a) => (Math.abs(a - el.offsetHeight) < 4 ? a : el.offsetHeight));
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  });
  const apartado = useApartado(180, abierto ? alto : 48);

  useEffect(() => {
    let vivo = true;
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const leer = async () => {
      clearTimeout(reloj);
      let activos = false;
      try {
        if (!document.hidden) {
          const res = await fetch("/api/tareas", { cache: "no-store" });
          if (res.ok && vivo) {
            const lista = (await res.json()) as Tarea[];
            // Cuando algo termina, la pantalla se refresca para mostrar el resultado.
            if (lista.some((t) => t.estado !== "corriendo" && corriendo.current.has(t.id))) router.refresh();
            corriendo.current = new Set(lista.filter((t) => t.estado === "corriendo").map((t) => t.id));
            activos = corriendo.current.size > 0;
            setTareas(lista);
          }
        }
      } catch {
        /* la app se está reiniciando: se reintenta en el siguiente ciclo */
      }
      if (vivo) reloj = setTimeout(() => void leer(), activos ? 4000 : 20000);
    };
    const ya = () => void leer();
    ya();
    window.addEventListener("tareas", ya);
    document.addEventListener("visibilitychange", ya);
    return () => {
      vivo = false;
      clearTimeout(reloj);
      window.removeEventListener("tareas", ya);
      document.removeEventListener("visibilitychange", ya);
    };
  }, [router]);

  const cambiar = (v: boolean) => {
    setAbierto(v);
    try {
      localStorage.setItem(CLAVE, v ? "1" : "0");
    } catch {
      /* sin almacenamiento */
    }
  };

  const cerrar = async (id: number) => {
    setTareas((xs) => xs.filter((t) => t.id !== id));
    await fetch("/api/tareas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => {});
  };

  if (!tareas.length) return null;
  const activas = tareas.filter((t) => t.estado === "corriendo").length;
  const titulo = activas ? `Trabajando (${activas})` : "Terminados";

  // El tutorial resalta algo que el panel taparía: se aparta, minimizado, a otra esquina.
  if (apartado)
    return (
      <p data-tutorial="trabajos" className={`fixed ${CLASE_LUGAR[apartado]} z-50 flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm shadow-[0_10px_30px_rgba(0,0,0,.12)]`} role="status" title="Se apartó para no tapar lo que señala el tutorial">
        {activas > 0 ? <span className="h-2 w-2 animate-pulse rounded-full bg-accent" aria-hidden /> : <Check size={14} className="text-ok" aria-hidden />}
        {titulo}
      </p>
    );

  if (!abierto)
    return (
      <button ref={panel as React.RefObject<HTMLButtonElement>} type="button" data-tutorial="trabajos" onClick={() => cambiar(true)} className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm shadow-[0_10px_30px_rgba(0,0,0,.12)]">
        {activas > 0 ? <span className="h-2 w-2 animate-pulse rounded-full bg-accent" aria-hidden /> : <Check size={14} className="text-ok" aria-hidden />}
        {titulo}
      </button>
    );

  return (
    <aside ref={panel} data-tutorial="trabajos" className="fixed bottom-4 right-4 z-50 flex max-h-[min(32rem,calc(100vh-2rem))] w-[min(22rem,calc(100vw-2rem))] flex-col rounded-2xl border border-line bg-surface shadow-[0_10px_30px_rgba(0,0,0,.12)]" aria-label="Trabajos en segundo plano" role="status" aria-live="polite">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          {activas > 0 && <span className="h-2 w-2 animate-pulse rounded-full bg-accent" aria-hidden />}
          {titulo}
        </h2>
        <button type="button" className="rounded-md p-1 text-ink-3 hover:bg-black/5 hover:text-ink" onClick={() => cambiar(false)} aria-label="Minimizar">
          <Minus size={15} strokeWidth={1.8} />
        </button>
      </div>
      <ul className="divide-y divide-line overflow-y-auto">
        {tareas.map((t) => (
          <li key={t.id} className="flex items-start gap-3 px-4 py-3 text-sm">
            <span className="mt-0.5 shrink-0">
              {t.estado === "corriendo" ? (
                <span className="relative flex h-5 w-5 items-center justify-center">
                  <span className="absolute h-5 w-5 animate-spin rounded-full border-2 border-accent/25 border-t-accent" aria-hidden />
                </span>
              ) : t.estado === "lista" ? (
                <Check size={18} className="text-ok" aria-hidden />
              ) : (
                <TriangleAlert size={18} className="text-bad" aria-hidden />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium leading-snug">{t.titulo}</p>
              <p className={`mt-0.5 text-xs ${t.estado === "fallida" ? "text-bad" : "text-ink-2"}`}>
                {t.estado === "corriendo" ? `En curso · ${duracion(t.segundos)}` : t.estado === "fallida" ? `No se pudo: ${t.mensaje}` : t.mensaje}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {t.persona && <Avatar nombre={t.persona} foto={t.foto} tipo={t.tipo ?? undefined} size={16} />}
                {t.estado !== "corriendo" && t.enlace && t.estado === "lista" && (
                  <Link href={t.enlace} onClick={() => void cerrar(t.id)} className="text-xs font-medium text-accent underline-offset-4 hover:underline">Ver resultado</Link>
                )}
              </div>
            </div>
            {t.estado !== "corriendo" && (
              <button type="button" onClick={() => void cerrar(t.id)} className="shrink-0 rounded-md p-1 text-ink-3 hover:bg-black/5 hover:text-ink" aria-label={`Cerrar aviso: ${t.titulo}`}>
                <X size={14} strokeWidth={2} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}
