"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { SidebarBrand } from "@/lib/queries";
import { AppLogo } from "./logo";
import { Avatar } from "./persona";
import { FILTRO_PERSONAS } from "./guardado";
import { abrirTutorial } from "./tutorial/eventos";
import { ChartColumnBig, CalendarDays, Check, Link2, LogOut, Megaphone, ChevronDown, GraduationCap, House, Images, Lightbulb, ListChecks, Menu, Palette, Plus, Settings, SquarePen } from "lucide-react";

const ic = { size: 18, strokeWidth: 1.6, "aria-hidden": true } as const;

const LAST = "ultima-marca";
const readLast = () => {
  try {
    return localStorage.getItem(LAST);
  } catch {
    return null;
  }
};
const subscribeLast = (cb: () => void) => {
  window.addEventListener(LAST, cb);
  return () => window.removeEventListener(LAST, cb);
};
const writeLast = (slug: string) => {
  try {
    if (localStorage.getItem(LAST) === slug) return;
    localStorage.setItem(LAST, slug);
    window.dispatchEvent(new Event(LAST));
  } catch {
    /* sin almacenamiento */
  }
};

// Lo último que se vio en cada sección: el contador va en naranja solo si hay algo más nuevo.
const VISTO = "visto";
const readVisto = () => {
  try {
    return localStorage.getItem(VISTO) ?? "{}";
  } catch {
    return "{}";
  }
};
const subscribeVisto = (cb: () => void) => {
  window.addEventListener(VISTO, cb);
  return () => window.removeEventListener(VISTO, cb);
};
const mapaVisto = (json: string): Record<string, number> => {
  try {
    return JSON.parse(json) as Record<string, number>;
  } catch {
    return {};
  }
};
const marcarVisto = (clave: string, valor: number) => {
  try {
    const m = mapaVisto(readVisto());
    if ((m[clave] ?? 0) >= valor) return;
    localStorage.setItem(VISTO, JSON.stringify({ ...m, [clave]: valor }));
    window.dispatchEvent(new Event(VISTO));
  } catch {
    /* sin almacenamiento */
  }
};

function Item({ href, icon, label, active, count, tone, onNavigate }: { href: string; icon: ReactNode; label: string; active: boolean; count?: number; tone?: "accent"; onNavigate?: () => void }) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${active ? "bg-surface font-medium text-ink shadow-[0_0_0_1px_var(--line)]" : "text-ink-2 hover:bg-[#efede5] hover:text-ink"}`}
    >
      <span className={active ? "text-accent" : "text-ink-3"}>{icon}</span>
      <span className="flex-1 truncate">{label}</span>
      {count ? <span className={`rounded-full px-1.5 text-xs ${tone === "accent" ? "bg-accent text-white" : "bg-[#e9e6dc] text-ink-2"}`}>{count}</span> : null}
    </Link>
  );
}

type UsuarioBarra = { nombre: string; email: string; foto: string; tipo: string };

export function Sidebar({ brands, usuario, salir }: { brands: SidebarBrand[]; usuario: UsuarioBarra | null; salir: () => Promise<void> }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false); // cajón en pantallas angostas
  const [picker, setPicker] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const fromPath = pathname.match(/^\/marcas\/([^/]+)/)?.[1];
  // Última marca abierta: así Ajustes o Inicio siguen mostrando el menú de esa marca.
  const last = useSyncExternalStore(subscribeLast, readLast, () => null);
  const slugActual = fromPath ? decodeURIComponent(fromPath) : last;
  const actual = brands.find((b) => b.slug === slugActual) ?? brands[0];

  useEffect(() => {
    if (fromPath) writeLast(decodeURIComponent(fromPath));
  }, [fromPath]);

  useEffect(() => {
    if (!picker) return;
    const close = (e: MouseEvent) => !pickerRef.current?.contains(e.target as Node) && setPicker(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [picker]);

  const cerrar = () => setOpen(false);
  const base = actual ? `/marcas/${actual.slug}` : "";
  // "Míos" (o la persona elegida) se guarda en el navegador: las secciones con filtro por persona lo llevan.
  const filtro = useSyncExternalStore(FILTRO_PERSONAS.subscribe, FILTRO_PERSONAS.read, () => null);
  const conDe = (href: string) => (filtro ? `${href}?de=${encodeURIComponent(filtro)}` : href);
  const is = (p: string) => pathname === p;
  const starts = (p: string) => pathname.startsWith(p);

  const visto = mapaVisto(useSyncExternalStore(subscribeVisto, readVisto, () => "{}"));
  const secciones = actual
    ? [
        { clave: `${actual.slug}:hoy`, ultimo: actual.ultHoy, abierta: is(base) },
        { clave: `${actual.slug}:posts`, ultimo: actual.ultBorrador, abierta: starts(`${base}/posts`) },
        { clave: `${actual.slug}:topics`, ultimo: actual.ultTopic, abierta: starts(`${base}/topics`) },
      ]
    : [];
  const nuevo = (k: number) => (secciones[k] && !secciones[k].abierta && secciones[k].ultimo > (visto[secciones[k].clave] ?? 0) ? ("accent" as const) : undefined);
  const porMarcar = secciones.filter((s) => s.abierta).map((s) => `${s.clave}=${s.ultimo}`).join("|");
  // Al abrir una sección, lo que tiene deja de contar como nuevo.
  useEffect(() => {
    for (const par of porMarcar.split("|").filter(Boolean)) {
      const [clave, valor] = par.split("=");
      marcarVisto(clave, Number(valor));
    }
  }, [porMarcar]);

  const contenido = (
    <div className="flex h-full flex-col gap-6 px-3 py-5">
      <Link href="/" onClick={cerrar} className="flex items-center gap-2.5 px-3 font-serif text-2xl tracking-tight text-ink">
        <AppLogo size={26} />
        Marketor
      </Link>

      {brands.length > 0 && (
        <div ref={pickerRef} className="relative" data-tutorial="selector-marca">
          <span className="mb-1 block px-3 text-[11px] font-medium uppercase tracking-wider text-ink-3">Marca</span>
          <button type="button" onClick={() => setPicker((v) => !v)} aria-expanded={picker} className="flex w-full items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-left text-sm hover:border-line-strong">
            <span className="flex-1 truncate font-medium">{actual?.nombre}</span>
            <ChevronDown size={14} strokeWidth={1.8} className="text-ink-3" aria-hidden />
          </button>
          {picker && (
            <div data-tutorial-extra className="absolute inset-x-0 top-full z-50 mt-1 rounded-xl border border-line bg-surface p-1 shadow-lg">
              {brands.map((b) => (
                <Link key={b.slug} href={conDe(`/marcas/${b.slug}`)} onClick={() => { setPicker(false); cerrar(); }} className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-[#f3f1ea] ${b.slug === actual?.slug ? "font-medium" : ""}`}>
                  <span className="flex-1 truncate">{b.nombre}</span>
                  {b.slug === actual?.slug && <Check size={15} strokeWidth={2} className="text-accent" aria-hidden />}
                </Link>
              ))}
              <div className="my-1 border-t border-line" />
              <Link href="/#nueva" onClick={() => { setPicker(false); cerrar(); }} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-ink-2 hover:bg-[#f3f1ea]">
                <Plus {...ic} /> Nueva marca o importar
              </Link>
            </div>
          )}
        </div>
      )}

      {actual && (
        <nav className="space-y-0.5" aria-label={`Secciones de ${actual.nombre}`} data-tutorial="menu-secciones">
          <Item href={conDe(base)} icon={<ListChecks {...ic} />} label="Pendientes" active={is(base)} count={actual.hoy || undefined} tone={nuevo(0)} onNavigate={cerrar} />
          <Item href={conDe(`${base}/calendario`)} icon={<CalendarDays {...ic} />} label="Calendario" active={starts(`${base}/calendario`)} onNavigate={cerrar} />
          <Item href={conDe(`${base}/posts`)} icon={<SquarePen {...ic} />} label="Posts" active={starts(`${base}/posts`)} count={actual.borradores || undefined} tone={nuevo(1)} onNavigate={cerrar} />
          <Item href={`${base}/topics`} icon={<Lightbulb {...ic} />} label="Topics" active={starts(`${base}/topics`)} count={actual.topics || undefined} tone={nuevo(2)} onNavigate={cerrar} />
          <Item href={`${base}/resultados`} icon={<ChartColumnBig {...ic} />} label="Resultados" active={starts(`${base}/resultados`)} onNavigate={cerrar} />
          <Item href={conDe(`${base}/ads`)} icon={<Megaphone {...ic} />} label="Anuncios" active={starts(`${base}/ads`)} onNavigate={cerrar} />
          <Item href={`${base}/referencias`} icon={<Images {...ic} />} label="Referencias" active={starts(`${base}/referencias`)} onNavigate={cerrar} />
          <Item href={`${base}/marca`} icon={<Palette {...ic} />} label="Marca y redes" active={starts(`${base}/marca`)} onNavigate={cerrar} />
        </nav>
      )}

      <nav className="mt-auto space-y-0.5 border-t border-line pt-4" aria-label="General">
        <Item href={conDe("/")} icon={<House {...ic} />} label="Todas las marcas" active={is("/")} onNavigate={cerrar} />
        <Item href="/cuentas" icon={<Link2 {...ic} />} label="Cuentas" active={starts("/cuentas")} onNavigate={cerrar} />
        <Item href="/ajustes" icon={<Settings {...ic} />} label="Ajustes" active={starts("/ajustes")} onNavigate={cerrar} />
        {usuario?.tipo !== "bot" && (
          <button
            type="button"
            data-tutorial="menu-tutorial"
            onClick={() => {
              cerrar();
              abrirTutorial();
            }}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-ink-2 hover:bg-[#efede5] hover:text-ink"
          >
            <span className="text-ink-3"><GraduationCap {...ic} /></span>
            <span className="flex-1 truncate">Tutorial</span>
          </button>
        )}
      </nav>

      {usuario && (
        <div className="flex items-center gap-2.5 border-t border-line px-2 pt-4">
          <Avatar nombre={usuario.nombre} foto={usuario.foto} tipo={usuario.tipo} size={30} />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-sm font-medium">{usuario.nombre}</p>
            <p className="truncate text-xs text-ink-3">{usuario.email}</p>
          </div>
          <form action={salir}>
            <button type="submit" className="rounded-md p-1.5 text-ink-3 hover:bg-[#efede5] hover:text-ink" aria-label="Cerrar sesión" title="Cerrar sesión">
              <LogOut size={16} strokeWidth={1.7} aria-hidden />
            </button>
          </form>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 border-r border-line bg-[#f5f3ec] lg:block">{contenido}</aside>
      <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-bg/95 px-4 py-3 backdrop-blur lg:hidden">
        <button type="button" className="btn btn-quiet btn-icon" aria-label="Abrir menú" data-tutorial="abrir-menu" onClick={() => setOpen(true)}>
          <Menu {...ic} />
        </button>
        <Link href="/" className="flex items-center gap-2 font-serif text-xl tracking-tight"><AppLogo size={22} />Marketor</Link>
        {actual && <span className="truncate text-sm text-ink-2">· {actual.nombre}</span>}
      </div>
      {open && (
        <div className="fixed inset-0 z-[55] lg:hidden" role="dialog" aria-modal="true" aria-label="Menú">
          <button type="button" className="absolute inset-0 bg-black/20" aria-label="Cerrar menú" onClick={cerrar} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-line bg-[#f5f3ec] shadow-lg">{contenido}</aside>
        </div>
      )}
    </>
  );
}
