"use client";

import { useCallback, useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles, TriangleAlert } from "lucide-react";
import type { TrabajoPost } from "@/lib/trabajo";
import type { FormState } from "@/app/actions";
import { avisarTarea } from "./tareas";

const clave = (t: TrabajoPost | null) => (t ? `${t.clase}:${t.id}` : "");
const FOCUSABLES = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * La página de un post mientras Claude trabaja en él: la página queda detrás, sin poder tocarse (`inert`), y encima
 * un modal con lo que está haciendo y su avance. El menú lateral y el aviso de trabajos siguen funcionando.
 * Pregunta cada 2 s; al terminar se cierra solo y la página se refresca; si falla, muestra el motivo con
 * «Reintentar» y «Cerrar». Un trabajo que empieza desde la misma página (avisarTarea) abre el modal al momento.
 */
export function ZonaTrabajo({
  postId,
  inicial,
  volver,
  reintentar,
  children,
}: {
  postId: number;
  inicial: TrabajoPost | null;
  /** A dónde ir sin esperar (los posts de la marca). */
  volver: string;
  reintentar: (tarea: number | null) => Promise<FormState>;
  children: ReactNode;
}) {
  const router = useRouter();
  const [refrescando, refrescar] = useTransition();
  const [t, setT] = useState<TrabajoPost | null>(inicial);
  // Lo que manda el servidor al refrescar: si trae un trabajo nuevo corriendo, se muestra.
  const [previo, setPrevio] = useState(clave(inicial));
  if (clave(inicial) !== previo) {
    setPrevio(clave(inicial));
    if (inicial?.estado === "corriendo" && clave(inicial) !== clave(t)) setT(inicial);
  }

  const leer = useCallback(
    async (seguir: TrabajoPost | null): Promise<TrabajoPost | null | undefined> => {
      try {
        const q = seguir ? `?seguir=${seguir.clase === "post" ? "post" : `tarea:${seguir.id}`}` : "";
        const res = await fetch(`/api/posts/${postId}/trabajo${q}`, { cache: "no-store" });
        if (!res.ok) return seguir ? null : undefined;
        return (await res.json()) as TrabajoPost | null;
      } catch {
        return undefined; // la app se está reiniciando: se vuelve a preguntar
      }
    },
    [postId],
  );

  // Mientras corre: preguntar cada 2 s (con la pestaña a la vista).
  const corriendo = t?.estado === "corriendo" ? t : null;
  useEffect(() => {
    if (!corriendo) return;
    let vivo = true;
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const ciclo = async () => {
      if (!document.hidden) {
        const r = await leer(corriendo);
        if (!vivo) return;
        if (r === null) {
          // El post ya no existe (alguien lo volvió a generar o lo borró).
          setT(null);
          router.refresh();
          return;
        }
        if (r) {
          if (r.estado === "lista") {
            // El modal sigue (como «Listo») hasta que llega la página con el resultado.
            setT(r);
            refrescar(() => router.refresh());
            return;
          }
          setT(r);
          if (r.estado === "fallida") {
            router.refresh();
            return;
          }
        }
      }
      reloj = setTimeout(() => void ciclo(), 2000);
    };
    reloj = setTimeout(() => void ciclo(), 1500);
    return () => {
      vivo = false;
      clearTimeout(reloj);
    };
    // Solo cambia de ciclo si cambia el trabajo, no con cada avance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave(corriendo), leer, router]);

  // Sin modal: un trabajo que se pide desde esta pantalla lo abre al momento.
  const abierto = !!t && !(t.estado === "lista" && !refrescando);
  useEffect(() => {
    if (abierto) return;
    const revisar = async () => {
      const r = await leer(null);
      if (r?.estado === "corriendo") setT(r);
    };
    const ya = () => void revisar();
    window.addEventListener("tareas", ya);
    return () => window.removeEventListener("tareas", ya);
  }, [abierto, leer]);

  return (
    <>
      {/* isolate: lo de la página no se pone encima del modal aunque tenga su propio z-index. */}
      <div className="isolate" inert={abierto}>
        {children}
      </div>
      {abierto && t && <Modal t={t} volver={volver} cerrar={() => cerrarTrabajo(t, setT)} reintentar={reintentar} alReintentar={(r) => setT(r)} leer={leer} />}
    </>
  );
}

function cerrarTrabajo(t: TrabajoPost, setT: (x: null) => void) {
  setT(null);
  // El error ya se vio aquí: el aviso flotante de ese trabajo también se cierra.
  if (t.clase === "tarea")
    void fetch("/api/tareas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: t.id }) })
      .then(() => avisarTarea())
      .catch(() => {});
}

function Modal({
  t,
  volver,
  cerrar,
  reintentar,
  alReintentar,
  leer,
}: {
  t: TrabajoPost;
  volver: string;
  cerrar: () => void;
  reintentar: (tarea: number | null) => Promise<FormState>;
  alReintentar: (t: TrabajoPost) => void;
  leer: (seguir: TrabajoPost | null) => Promise<TrabajoPost | null | undefined>;
}) {
  const id = useId();
  const caja = useRef<HTMLDivElement>(null);
  const [pendiente, empezar] = useTransition();
  const [fallo, setFallo] = useState("");
  const fallida = t.estado === "fallida";

  // Al abrir (y al pasar a error): el foco entra al modal, salvo que la persona esté en el menú o en el tutorial.
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const activo = document.activeElement;
    const libre = !activo || activo === document.body || !!activo.closest("[inert]") || el.contains(activo);
    if (libre) (el.querySelector<HTMLElement>("[data-foco-inicial]") ?? el).focus({ preventScroll: true });
  }, [fallida]);

  // Foco atrapado: Tab y Shift+Tab dan la vuelta dentro del modal. Escape cierra solo si ya falló.
  const tecla = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && fallida) {
      e.preventDefault();
      cerrar();
      return;
    }
    if (e.key !== "Tab" || !caja.current) return;
    const xs = [...caja.current.querySelectorAll<HTMLElement>(FOCUSABLES)];
    if (!xs.length) {
      e.preventDefault();
      return;
    }
    const primero = xs[0];
    const ultimo = xs[xs.length - 1];
    if (e.shiftKey && (document.activeElement === primero || document.activeElement === caja.current)) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault();
      primero.focus();
    }
  };

  const otraVez = () =>
    empezar(async () => {
      setFallo("");
      // Una generación lleva al post nuevo (la acción redirige); una tarea se vuelve a lanzar aquí mismo.
      const r = await reintentar(t.clase === "post" ? null : t.id);
      if (r?.error) {
        setFallo(r.error);
        return;
      }
      avisarTarea();
      const nuevo = await leer(null);
      if (nuevo?.estado === "corriendo") alReintentar(nuevo);
    });

  const lista = t.estado === "lista";
  const determinado = (t.progreso !== null && !fallida) || lista;
  const progreso = lista ? 100 : (t.progreso ?? 0);
  const titulo = fallida ? `${t.titulo}: no se pudo terminar` : lista ? "Listo" : t.titulo;

  return (
    // Cubre solo el área de contenido: debajo del encabezado del celular y a la derecha del menú lateral.
    <div className="fixed inset-0 z-[15] flex items-center justify-center bg-bg/80 p-4 backdrop-blur-[2px] lg:left-60" data-construyendo>
      <div
        ref={caja}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        aria-describedby={`${id}-d`}
        tabIndex={-1}
        onKeyDown={tecla}
        data-tutorial="construyendo"
        data-construyendo
        className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-[0_18px_50px_rgba(31,30,29,.16)] outline-none"
      >
        <div className="flex items-start gap-3">
          <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${fallida ? "bg-bad-soft text-bad" : "bg-accent-soft text-accent"}`} aria-hidden>
            {fallida ? <TriangleAlert size={18} /> : <Sparkles size={18} />}
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={`${id}-t`} className="font-serif text-xl leading-snug tracking-tight">{titulo}</h2>
            {!fallida && <p className="mt-0.5 text-sm text-ink-2">Claude está trabajando en este post. Mientras tanto no se puede editar.</p>}
          </div>
        </div>

        {fallida ? (
          <div id={`${id}-d`} className="mt-4 space-y-3">
            <p className="whitespace-pre-wrap rounded-xl bg-bad-soft px-4 py-3 text-sm text-bad">{t.error || "No se pudo terminar."}</p>
            {fallo && <p className="rounded-xl bg-bad-soft px-4 py-3 text-sm text-bad" role="alert">No se pudo reintentar: {fallo}</p>}
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button type="button" className="btn" onClick={cerrar} data-foco-inicial={t.reintentable ? undefined : true}>Cerrar</button>
              {t.reintentable && (
                <button type="button" className="btn btn-primary" onClick={otraVez} disabled={pendiente} data-foco-inicial>
                  {pendiente ? "Reintentando…" : "Reintentar"}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-5">
            <div
              role="progressbar"
              aria-label={t.titulo}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={determinado ? progreso : undefined}
              aria-valuetext={t.etapa || "En curso"}
              className="relative h-2 overflow-hidden rounded-full bg-accent-soft"
            >
              {determinado ? (
                <div className="h-full rounded-full bg-accent transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: `${Math.max(4, progreso)}%` }} />
              ) : (
                <div className="barra-indeterminada" />
              )}
            </div>
            <p id={`${id}-d`} className="mt-3 flex items-baseline justify-between gap-3 text-sm" aria-live="polite">
              <span>{lista ? "Abriendo el resultado…" : t.etapa || "Empezando…"}</span>
              {determinado && <span className="shrink-0 tabular-nums text-ink-3">{progreso}%</span>}
            </p>
            <p className="mt-4 border-t border-line pt-4 text-sm text-ink-2">Puedes ir a otra sección: te avisamos cuando termine.</p>
            <div className="mt-3 flex justify-end">
              <Link href={volver} className="btn btn-sm" data-foco-inicial>Ir a los posts</Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
