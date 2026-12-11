"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition, type CSSProperties } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bot, Check, ChevronRight, GraduationCap, X } from "lucide-react";
import type { CambioTutorial, Hechos, Progreso } from "@/lib/tutorial";
import { regenerar } from "@/app/actions";
import { CopyButton } from "../client";
import { toast } from "../toaster";
import { EVENTO_TUTORIAL } from "./eventos";
import { indiceDe, PASOS, type Ctx, type Paso } from "./pasos";

type Datos = { progreso: Progreso | null; hechos: Hechos };
type Caja = { x: number; y: number; w: number; h: number };

const ANCHO_NOTA = 360;
const MARGEN = 14;
const ESTRECHO = 640;

/** Sin query ni hash: para saber si ya estamos en la pantalla del paso. */
const camino = (r: string) => r.split(/[?#]/)[0];
const enRuta = (r: string, pathname: string) => camino(r) === pathname;

/** El primer elemento que se ve de verdad (el menú lateral existe dos veces: fijo y en cajón). */
function primeroVisible(selectores: string[]): HTMLElement | null {
  for (const s of selectores) {
    for (const el of document.querySelectorAll<HTMLElement>(s)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) !== false) return el;
    }
  }
  return null;
}

const esFijo = (el: HTMLElement) => {
  for (let x: HTMLElement | null = el; x; x = x.parentElement) if (getComputedStyle(x).position === "fixed") return true;
  return false;
};

/**
 * Hasta dónde resaltar algo muy alto (Identidad, Redes, el formulario de anuncios): el encabezado y los
 * primeros campos, bajando por los hijos hasta `limite` px desde `top`. Así la nota cabe al lado o debajo.
 */
function corte(el: Element, top: number, limite: number): number {
  let fondo = top;
  for (const hijo of el.children) {
    const r = hijo.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.bottom - top <= limite) {
      fondo = Math.max(fondo, r.bottom);
      continue;
    }
    // Este hijo pasa del límite: si todavía no hay casi nada, se baja a sus hijos para tomar un trozo.
    if (fondo - top < limite / 2 && hijo.children.length) fondo = Math.max(fondo, corte(hijo, top, limite));
    break;
  }
  return fondo > top ? fondo : top + limite;
}

const mismaCaja = (a: Caja | null, b: Caja | null) => a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h);

/** Dónde va la nota: junto al resaltado sin taparlo (derecha, izquierda, abajo, arriba) o en una esquina. */
function lugarNota(r: Caja | null, alto: number, vw: number, vh: number): CSSProperties {
  if (vw < ESTRECHO) {
    // En pantallas angostas la nota va abajo como hoja; arriba si lo resaltado quedó en la mitad de abajo.
    const arriba = !!r && r.y + r.h / 2 > vh * 0.55;
    return arriba ? { left: 12, right: 12, top: 64 } : { left: 12, right: 12, bottom: 12 };
  }
  const W = Math.min(ANCHO_NOTA, vw - 2 * MARGEN);
  if (!r) return { left: Math.round((vw - W) / 2), top: Math.max(MARGEN, Math.round((vh - alto) / 2)), width: W };
  const yJunto = Math.min(Math.max(r.y, MARGEN), vh - alto - MARGEN);
  const xJunto = Math.min(Math.max(r.x, MARGEN), vw - W - MARGEN);
  const opciones: { ok: boolean; s: CSSProperties }[] = [
    { ok: r.x + r.w + MARGEN + W <= vw - MARGEN, s: { left: r.x + r.w + MARGEN, top: yJunto } },
    { ok: r.x - MARGEN - W >= MARGEN, s: { left: r.x - MARGEN - W, top: yJunto } },
    { ok: r.y + r.h + MARGEN + alto <= vh - MARGEN, s: { left: xJunto, top: r.y + r.h + MARGEN } },
    { ok: r.y - MARGEN - alto >= MARGEN, s: { left: xJunto, top: r.y - MARGEN - alto } },
  ];
  const libre = opciones.find((o) => o.ok);
  if (libre) return { ...libre.s, width: W };
  // Lo resaltado ocupa casi todo: la esquina más lejos de su centro.
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  return { width: W, ...(cx > vw / 2 ? { left: MARGEN } : { right: MARGEN }), ...(cy > vh / 2 ? { top: MARGEN } : { bottom: MARGEN }) };
}

/**
 * Tutorial guiado: lleva a cada pantalla, resalta lo que se usa ahí y deja una nota con qué se hace, por qué
 * y qué se le puede pedir al agente. Es real: avanza cuando detecta que la persona lo hizo (el topic, el post,
 * la fecha…). El avance se guarda en la base, así sigue en otro equipo.
 */
export function Tutorial({ brands, persona }: { brands: { slug: string; nombre: string }[]; persona: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const [datos, setDatos] = useState<Datos | null>(null);
  const [caja, setCaja] = useState<Caja | null>(null);
  const [vista, setVista] = useState({ vw: 1280, vh: 800 });
  const [altoNota, setAltoNota] = useState(320);
  const [reintentando, startReintento] = useTransition();
  // Mientras el tutorial lleva a otra pantalla: no hace falta decir "este paso es en …".
  const [yendo, setYendo] = useState<{ desde: string; a: string } | null>(null);
  const nota = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const progreso = datos?.progreso ?? null;
  const activo = persona && progreso?.estado === "activo";
  const i = progreso ? indiceDe(progreso.paso) : 0;
  const paso: Paso = PASOS[i];
  const ctx: Ctx = { h: datos?.hechos ?? null, brands, origen: typeof window === "undefined" ? "" : window.location.origin };
  const vivo = useRef({ progreso, ctx, i });
  useEffect(() => {
    vivo.current = { progreso, ctx, i };
  });

  const cargar = useCallback(async () => {
    const r = await fetch("/api/tutorial", { cache: "no-store" }).catch(() => null);
    if (r?.ok) setDatos((await r.json()) as Datos);
  }, []);

  const guardar = useCallback(async (c: CambioTutorial): Promise<Datos | null> => {
    // Al instante en pantalla; el servidor confirma y trae lo que ya existe.
    if ((c.paso || c.estado) && !c.reiniciar)
      setDatos((d) => (d?.progreso ? { ...d, progreso: { ...d.progreso, ...(c.paso ? { paso: c.paso } : {}), ...(c.estado ? { estado: c.estado as Progreso["estado"] } : {}) } } : d));
    const r = await fetch("/api/tutorial", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c) }).catch(() => null);
    if (!r?.ok) {
      toast("No se pudo guardar el avance del tutorial.", "error");
      return null;
    }
    const d = (await r.json()) as Datos;
    setDatos(d);
    return d;
  }, []);

  /** Va al paso k (saltando los que no hacen falta) y a su pantalla. */
  const irA = useCallback(
    async (k: number, dir: 1 | -1, c?: Ctx, extra?: CambioTutorial) => {
      const ctxAhora = c ?? vivo.current.ctx;
      let j = Math.min(Math.max(k, 0), PASOS.length - 1);
      while (j > 0 && j < PASOS.length - 1 && PASOS[j].saltar?.(ctxAhora)) j += dir;
      const p = PASOS[j];
      const d = await guardar({ ...extra, paso: p.id });
      const ctxNuevo = d ? { ...ctxAhora, h: d.hechos } : ctxAhora;
      const r = p.ruta?.(ctxNuevo);
      if (r && (!enRuta(r, window.location.pathname) || (r.includes("?") && !window.location.search))) {
        setYendo({ desde: window.location.pathname, a: camino(r) });
        router.push(r);
      }
    },
    [guardar, router],
  );

  // Al entrar: la primera vez arranca solo; después sigue donde iba.
  useEffect(() => {
    if (!persona) return;
    let fuera = false;
    void (async () => {
      const r = await fetch("/api/tutorial", { cache: "no-store" }).catch(() => null);
      if (!r?.ok || fuera) return;
      const d = (await r.json()) as Datos;
      setDatos(d);
      if (!d.progreso) await guardar({ estado: "activo", paso: "bienvenida" });
    })();
    return () => {
      fuera = true;
    };
  }, [persona, guardar]);

  // "Tutorial" en el menú: lo retoma o, si ya terminó o se saltó, empieza de nuevo.
  useEffect(() => {
    const abrir = () => {
      const p = vivo.current.progreso;
      if (!p || p.estado === "terminado" || p.estado === "saltado") void guardar({ reiniciar: true, estado: "activo", paso: "bienvenida" });
      else if (p.estado === "pausado") void irA(indiceDe(p.paso), 1, undefined, { estado: "activo" });
    };
    window.addEventListener(EVENTO_TUTORIAL, abrir);
    return () => window.removeEventListener(EVENTO_TUTORIAL, abrir);
  }, [guardar, irA]);

  // Mientras está abierto, revisa cada pocos segundos lo que ya se hizo (y al cambiar de pantalla).
  useEffect(() => {
    if (!activo) return;
    const reloj = setInterval(() => {
      if (!document.hidden) void cargar();
    }, 3500);
    return () => clearInterval(reloj);
  }, [activo, cargar]);
  useEffect(() => {
    if (!activo) return;
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [activo, pathname, cargar]);

  const hecho = paso.hecho ? paso.hecho(ctx) : null;
  const marcaActual = ctx.h?.marca ?? null;
  const post = marcaActual?.post ?? null;
  const fallo = paso.id === "trabajos" && (post?.estado === "fallido" || (!post?.generando && marcaActual?.tarea?.estado === "fallida")) ? (post?.error || marcaActual?.tarea?.mensaje || "Claude no pudo terminar.") : null;

  // Cuando lo que pide el paso aparece hecho, avanza solo (con una pausa para ver el "Hecho").
  const antes = useRef<{ id: string; v: boolean | null } | null>(null);
  useEffect(() => {
    if (!activo) return;
    const previo = antes.current;
    antes.current = { id: paso.id, v: hecho };
    if (previo?.id === paso.id && previo.v === false && hecho) {
      const id = paso.id;
      const t = setTimeout(() => {
        if (vivo.current.progreso?.paso === id) void irA(indiceDe(id) + 1, 1);
      }, 1400);
      return () => clearTimeout(t);
    }
  }, [activo, hecho, paso.id, irA]);

  // El topic y el post del tutorial quedan guardados al aparecer, para no perderlos de vista.
  const topicId = marcaActual?.topic?.id ?? null;
  const postId = post?.id ?? null;
  const enviado = useRef("");
  useEffect(() => {
    if (!activo || !progreso) return;
    const cambio = topicId && progreso.topic !== topicId ? { topic: topicId } : postId && progreso.post !== postId ? { post: postId } : null;
    // Una sola vez por valor: no se repite mientras el servidor responde.
    const firma = JSON.stringify(cambio);
    if (!cambio || enviado.current === firma) return;
    enviado.current = firma;
    const t = setTimeout(() => void guardar(cambio), 0);
    return () => clearTimeout(t);
  }, [activo, progreso, topicId, postId, guardar]);

  // Si la persona ya entró a una marca desde el menú, esa es la del tutorial.
  const slugRuta = pathname.match(/^\/marcas\/([^/]+)/)?.[1];
  useEffect(() => {
    if (!activo || paso.id !== "marca" || !slugRuta || marcaActual) return;
    const s = decodeURIComponent(slugRuta);
    if (!brands.some((b) => b.slug === s)) return;
    const t = setTimeout(() => void irA(i + 1, 1, undefined, { marca: s }), 0);
    return () => clearTimeout(t);
  }, [activo, paso.id, slugRuta, marcaActual, brands, i, irA]);

  // Si la marca del tutorial ya no existe, vuelve a elegirla.
  useEffect(() => {
    if (!(activo && datos && progreso?.marca && !datos.hechos.marca && i > indiceDe("marca"))) return;
    const t = setTimeout(() => void guardar({ paso: "marca", marca: null }), 0);
    return () => clearTimeout(t);
  }, [activo, datos, progreso?.marca, i, guardar]);

  // Sigue al elemento resaltado (se mueve al hacer scroll, al cargar la pantalla o al abrir el cajón).
  const selectores = (activo ? paso.objetivo?.(ctx) : undefined) ?? [];
  const clave = selectores.join("|");
  const rutaPaso = activo ? paso.ruta?.(ctx) ?? null : null;
  const enPantalla = !rutaPaso || enRuta(rutaPaso, pathname);
  const desplazado = useRef("");
  useEffect(() => {
    if (!activo) return;
    const sel = clave ? clave.split("|") : [];
    let raf = 0;
    const tick = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setVista((v) => (v.vw === vw && v.vh === vh ? v : { vw, vh }));
      const el = enPantalla && sel.length ? primeroVisible(sel) : null;
      let c: Caja | null = null;
      if (el) {
        const marcaPaso = `${paso.id}:${clave}`;
        if (desplazado.current !== marcaPaso && !esFijo(el)) {
          desplazado.current = marcaPaso;
          const r0 = el.getBoundingClientRect();
          const tope = vw < ESTRECHO ? 72 : 24;
          const fuera = r0.top < tope || r0.bottom > vh - (vw < ESTRECHO ? vh * 0.5 : 24);
          if (fuera) window.scrollTo({ top: window.scrollY + r0.top - (vw < ESTRECHO ? tope : Math.max(tope, (vh - Math.min(r0.height, vh)) / 2)), behavior: "smooth" });
        }
        const r = el.getBoundingClientRect();
        let { left, top, right, bottom } = r;
        // Muy alto: solo su parte de arriba (encabezado y primeros campos).
        if (r.height > vh * 0.5) bottom = Math.min(bottom, corte(el, top, Math.max(180, vh * 0.32)));
        // Lo que abre (la lista del selector de marca) cuenta como parte de lo resaltado.
        for (const extra of el.querySelectorAll("[data-tutorial-extra]")) {
          const e = extra.getBoundingClientRect();
          if (e.width === 0 || e.height === 0) continue;
          left = Math.min(left, e.left);
          top = Math.min(top, e.top);
          right = Math.max(right, e.right);
          bottom = Math.max(bottom, e.bottom);
        }
        const pad = 6;
        const x = Math.max(2, left - pad);
        const y = Math.max(2, top - pad);
        c = { x: Math.round(x), y: Math.round(y), w: Math.round(Math.min(vw - 2, right + pad) - x), h: Math.round(Math.min(vh - 2, bottom + pad) - y) };
        if (c.h <= 0 || c.w <= 0) c = null;
      }
      setCaja((a) => (mismaCaja(a, c) ? a : c));
      if (nota.current) {
        const alto = nota.current.offsetHeight;
        setAltoNota((a) => (Math.abs(a - alto) < 2 ? a : alto));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [activo, clave, enPantalla, paso.id]);

  // Cada paso nuevo lleva el foco del teclado a la nota (sin mover la página).
  useLayoutEffect(() => {
    if (activo) titulo.current?.focus({ preventScroll: true });
  }, [activo, paso.id]);

  const salir = useCallback(() => {
    void guardar({ estado: "pausado" });
    toast("Tutorial en pausa. Retómalo desde «Tutorial» en el menú.", "info");
  }, [guardar]);

  const puedeSeguir = !(paso.obligatorio && !hecho);
  const siguiente = useCallback(() => {
    if (paso.id === "fin") {
      void guardar({ estado: "terminado" });
      toast("¡Tutorial terminado! Vuelve a verlo cuando quieras desde el menú.");
      return;
    }
    if (puedeSeguir) void irA(i + 1, 1);
  }, [paso.id, puedeSeguir, i, irA, guardar]);
  const anterior = useCallback(() => {
    if (i > 0) void irA(i - 1, -1);
  }, [i, irA]);

  // Teclado: Escape sale; flechas cambian de paso (si no se está escribiendo).
  useEffect(() => {
    if (!activo) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const el = e.target as HTMLElement | null;
      const escribiendo = !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
      if (e.key === "Escape") {
        // Primero se cierra el cajón del menú (el modal «Construyendo» del post no cuenta: no se cierra con Escape).
        if (document.querySelector('[role="dialog"][aria-modal="true"]:not([data-construyendo])')) return;
        salir();
      } else if (!escribiendo && e.key === "ArrowRight") siguiente();
      else if (!escribiendo && e.key === "ArrowLeft") anterior();
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [activo, salir, siguiente, anterior]);

  if (!activo || !datos) return null;

  const visibles = PASOS.filter((p) => p.id === paso.id || !p.saltar?.(ctx));
  const n = visibles.indexOf(paso) + 1;
  const centrada = !paso.objetivo;
  const agente = paso.agente(ctx);
  const estrecho = vista.vw < ESTRECHO;
  const lugar = lugarNota(enPantalla ? caja : null, altoNota, vista.vw, vista.vh);
  const claude = ctx.h?.claude ?? "ok";

  const elegirMarca = (slug: string) => void irA(i + 1, 1, undefined, { marca: slug });

  return (
    <>
      {centrada ? (
        <div aria-hidden className="pointer-events-none fixed inset-0 z-[60] bg-[rgba(31,30,29,.32)]" />
      ) : caja && enPantalla ? (
        <div
          aria-hidden
          data-tutorial-resalte={clave}
          className="pointer-events-none fixed z-[60] rounded-xl ring-2 ring-accent ring-offset-2 ring-offset-transparent transition-[left,top,width,height] duration-300 ease-out motion-reduce:transition-none"
          style={{ left: caja.x, top: caja.y, width: caja.w, height: caja.h, boxShadow: "0 0 0 9999px rgba(31,30,29,.34)" }}
        />
      ) : null}

      <div
        ref={nota}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tutorial-titulo"
        className={`fixed z-[70] flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_18px_50px_rgba(31,30,29,.22)] ${estrecho ? "max-h-[50vh]" : "max-h-[calc(100vh-28px)]"}`}
        style={lugar}
      >
        <div className="h-1 bg-[#efece4]" aria-hidden>
          <div className="h-full bg-accent transition-[width] duration-500" style={{ width: `${(n / visibles.length) * 100}%` }} />
        </div>
        <div className="flex items-center gap-2 px-4 pt-3 text-xs text-ink-3">
          <GraduationCap size={14} strokeWidth={1.8} className="text-accent" aria-hidden />
          <span>Tutorial · paso {n} de {visibles.length}</span>
          <span className="ml-auto flex items-center gap-1">
            {i > 0 && (
              <button type="button" className="rounded-md px-1.5 py-0.5 hover:bg-[#efede5] hover:text-ink" onClick={() => void guardar({ reiniciar: true, estado: "activo", paso: "bienvenida" })}>
                Empezar de nuevo
              </button>
            )}
            <button type="button" className="rounded-md p-1 hover:bg-[#efede5] hover:text-ink" onClick={salir} aria-label="Salir del tutorial (Escape)" title="Salir (Escape)">
              <X size={15} strokeWidth={1.8} />
            </button>
          </span>
        </div>

        <div className="overflow-y-auto px-4 pb-3 pt-1.5">
          <h2 id="tutorial-titulo" ref={titulo} tabIndex={-1} className="font-serif text-[22px] leading-tight tracking-tight outline-none">{paso.titulo(ctx)}</h2>
          <div className="mt-2 space-y-2 text-sm leading-relaxed text-ink-2">
            {paso.texto(ctx).map((p, k) => <p key={k}>{p}</p>)}
          </div>

          {paso.id === "bienvenida" && (
            <p className={`mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${claude === "ok" ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn"}`}>
              {claude === "ok" ? <Check size={16} className="mt-0.5 shrink-0" aria-hidden /> : <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-warn" aria-hidden />}
              {claude === "ok" ? "Claude está conectado." : claude === "falta" ? "Claude no está conectado todavía: el siguiente paso te lleva a conectarlo." : claude === "invalida" ? "La llave de Claude guardada no funciona: el siguiente paso te lleva a cambiarla." : "No se pudo comprobar la llave de Claude: el siguiente paso te lleva a revisarla."}
            </p>
          )}

          {paso.id === "marca" && brands.length > 0 && (
            <ul className="mt-3 max-h-44 space-y-1 overflow-y-auto" aria-label="Marcas">
              {brands.map((b) => (
                <li key={b.slug}>
                  <button type="button" onClick={() => elegirMarca(b.slug)} className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm hover:border-line-strong hover:bg-[#f7f5ef] ${marcaActual?.slug === b.slug ? "border-accent" : "border-line"}`}>
                    <span className="flex-1 truncate font-medium">{b.nombre}</span>
                    {marcaActual?.slug === b.slug ? <Check size={15} className="text-accent" aria-hidden /> : <ChevronRight size={15} className="text-ink-3" aria-hidden />}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {!enPantalla && rutaPaso && !(yendo && yendo.desde === pathname && yendo.a === camino(rutaPaso)) && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-[#f5f3ec] px-3 py-2 text-sm">
              <span className="flex-1 text-ink-2">Este paso es en {paso.pantalla}.</span>
              <button type="button" className="btn btn-sm" onClick={() => router.push(rutaPaso)}>Ir a {paso.pantalla}</button>
            </div>
          )}

          {fallo ? (
            <div className="mt-3 rounded-lg bg-bad-soft px-3 py-2.5 text-sm text-bad" role="alert">
              <p className="font-medium">No se pudo generar el post.</p>
              <p className="mt-0.5">{fallo}</p>
              {claude !== "ok" && <p className="mt-1">Es la llave de Claude: cámbiala en Ajustes y vuelve a intentarlo.</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                {post && marcaActual && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={reintentando}
                    onClick={() =>
                      startReintento(async () => {
                        const r = await regenerar(marcaActual.slug, post.id);
                        if (r?.error) toast(r.error, "error");
                        await cargar();
                      })
                    }
                  >
                    {reintentando ? "Reintentando…" : "Reintentar"}
                  </button>
                )}
                {claude !== "ok" && <button type="button" className="btn btn-sm" onClick={() => router.push("/ajustes")}>Ir a Ajustes</button>}
              </div>
            </div>
          ) : hecho !== null && enPantalla ? (
            <p className={`mt-3 flex items-center gap-2 text-sm ${hecho ? "text-ok" : "text-ink-2"}`} role="status" aria-live="polite">
              {hecho ? <Check size={16} aria-hidden /> : <span className="h-2 w-2 animate-pulse rounded-full bg-accent" aria-hidden />}
              {hecho ? "Hecho" : `${paso.espera ?? "Esperando"}…`}
            </p>
          ) : null}

          {paso.id === "agentes" && (
            <p className="mt-3 text-sm">
              <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer" className="text-accent underline underline-offset-4">Abrir la guía de la API</a>
            </p>
          )}

          <div className="mt-4 rounded-xl border border-line bg-[#f7f5ef] p-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-ink-2">
              <Bot size={14} strokeWidth={1.8} aria-hidden /> Pídeselo al agente
            </p>
            <div className="mt-1.5 flex items-start gap-2">
              <p className="min-w-0 flex-1 break-words text-sm text-ink">“{agente.frase}”</p>
              <CopyButton text={agente.frase} label="Copiar" className="btn btn-sm shrink-0" />
            </div>
            {agente.nota && <p className="mt-1 text-xs text-ink-3">{agente.nota}</p>}
            <details className="group mt-2">
              <summary className="flex items-center gap-1 text-xs text-ink-2 hover:text-ink">
                <ChevronRight size={13} className="transition group-open:rotate-90" aria-hidden /> Qué hace el agente por la API
              </summary>
              <ul className="mt-1.5 space-y-1">
                {agente.api.map((l, k) => (
                  <li key={k} className="break-all font-mono text-[11px] leading-snug text-ink">
                    <span className="font-semibold text-accent">{l.m}</span> /api/v1{l.ruta}
                    {l.nota && <span className="font-sans text-ink-3"> · {l.nota}</span>}
                  </li>
                ))}
              </ul>
            </details>
          </div>
        </div>

        <div className="flex items-center gap-2 border-t border-line px-4 py-2.5">
          {paso.id === "bienvenida" ? (
            <button type="button" className="btn btn-sm btn-quiet" onClick={() => void guardar({ estado: "saltado" })}>Ahora no</button>
          ) : (
            <button type="button" className="btn btn-sm btn-quiet" onClick={anterior} disabled={i === 0}>← Anterior</button>
          )}
          <button
            type="button"
            title="Flecha derecha"
            className={`ml-auto btn btn-sm ${hecho === false && !paso.obligatorio ? "" : "btn-primary"}`}
            onClick={siguiente}
            disabled={!puedeSeguir}
          >
            {paso.id === "bienvenida" ? "Empezar" : paso.id === "fin" ? "Terminar" : hecho === false && !paso.obligatorio ? (paso.opcional ? "Ahora no, seguir →" : "Seguir sin hacerlo →") : "Siguiente →"}
          </button>
        </div>
      </div>
    </>
  );
}
