import type { ReactNode } from "react";

/**
 * Esqueletos de carga: bloques grises con la forma del contenido que viene, con un brillo suave (sin animación si la
 * persona pide menos movimiento, ver `.skeleton` en globals.css). Los lectores de pantalla oyen solo «Cargando…».
 * Cada pantalla tiene el suyo, y el mismo sirve en su `loading.tsx` y en el `<Suspense>` de la página, para que no
 * salte de uno a otro.
 */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`skeleton rounded-md ${className}`} />;
}

/** Envoltura de una pantalla que carga: `aria-busy` y el aviso para lectores de pantalla. */
export function Cargando({ children, etiqueta = "Cargando…", className = "" }: { children: ReactNode; etiqueta?: string; className?: string }) {
  return (
    <div aria-busy="true" role="status" className={className}>
      <span className="sr-only">{etiqueta}</span>
      <div aria-hidden>{children}</div>
    </div>
  );
}

/** Título de pantalla (y su subtítulo). */
function Titulo({ ancho = "w-64", sub = true }: { ancho?: string; sub?: boolean }) {
  return (
    <div className="mb-6">
      <Skeleton className={`h-10 ${ancho} max-w-full rounded-lg`} />
      {sub && <Skeleton className="mt-3 h-4 w-96 max-w-full" />}
    </div>
  );
}

/** Encabezado de sección (MAYÚSCULAS pequeñas). */
const Seccion = ({ ancho = "w-40" }: { ancho?: string }) => <Skeleton className={`mb-3 h-3.5 ${ancho}`} />;

/** Una fila de post: miniatura vertical y tres líneas. */
function FilaPost() {
  return (
    <div className="flex gap-4 rounded-2xl border border-line bg-surface p-4">
      <Skeleton className="h-[72px] w-14 shrink-0 rounded-lg" />
      <div className="flex-1 space-y-2.5 py-1">
        <Skeleton className="h-3 w-1/3" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-3 w-1/2" />
      </div>
    </div>
  );
}

/** Campo de formulario: etiqueta y caja. */
function Campo({ alto = "h-9" }: { alto?: string }) {
  return (
    <div>
      <Skeleton className="mb-2 h-3 w-24" />
      <Skeleton className={`${alto} w-full rounded-[10px]`} />
    </div>
  );
}

const n = (k: number) => Array.from({ length: k }, (_, i) => i);

/** Genérico: título y tarjetas de lista. */
export function EsqueletoLista({ filas = 4 }: { filas?: number }) {
  return (
    <Cargando>
      <Titulo />
      <div className="space-y-3">
        {n(filas).map((i) => <FilaPost key={i} />)}
      </div>
    </Cargando>
  );
}

/** Inicio: tarjetas de marcas y los formularios de abajo. */
export function EsqueletoInicio() {
  return (
    <Cargando>
      <Titulo ancho="w-40" sub={false} />
      <div className="mb-10 grid gap-4 sm:grid-cols-2">
        {n(2).map((i) => (
          <div key={i} className="card p-6">
            <Skeleton className="h-7 w-1/2" />
            <Skeleton className="mt-2 h-3.5 w-3/4" />
            <div className="mt-5 grid grid-cols-3 gap-2">
              {n(3).map((k) => <Skeleton key={k} className="h-14 rounded-lg" />)}
            </div>
          </div>
        ))}
      </div>
      <Seccion />
      <div className="card space-y-4 p-5">
        <Campo />
        <Skeleton className="h-9 w-32 rounded-[10px]" />
      </div>
    </Cargando>
  );
}

/** Pendientes de una marca: secciones con filas de posts y la lista de días vacíos. */
export function EsqueletoPendientes() {
  return (
    <Cargando>
      <Titulo ancho="w-80" sub={false} />
      {[2, 3].map((filas, s) => (
        <div key={s} className="mb-10">
          <Seccion ancho={s ? "w-32" : "w-44"} />
          <div className="space-y-3">{n(filas).map((i) => <FilaPost key={i} />)}</div>
        </div>
      ))}
      <Seccion ancho="w-64" />
      <div className="card divide-y divide-line">
        {n(3).map((i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3">
            <Skeleton className="h-5 w-20 rounded-full" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-8 w-24 rounded-[10px]" />
          </div>
        ))}
      </div>
    </Cargando>
  );
}

/** Lista de posts: filtros y tarjetas con miniatura. */
export function EsqueletoPosts() {
  return (
    <Cargando>
      <Titulo ancho="w-40" />
      <div className="mb-5 flex flex-wrap gap-2">
        {n(5).map((i) => <Skeleton key={i} className="h-8 w-24 rounded-full" />)}
      </div>
      <div className="space-y-3">{n(6).map((i) => <FilaPost key={i} />)}</div>
    </Cargando>
  );
}

/** Un post (o un anuncio): encabezado, vista previa a la izquierda y el formulario a la derecha. */
export function EsqueletoPost() {
  return (
    <Cargando>
      <Skeleton className="mb-4 h-4 w-32" />
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <Skeleton className="h-9 w-3/4 max-w-xl rounded-lg" />
          <div className="mt-3 flex flex-wrap gap-2">
            <Skeleton className="h-6 w-20 rounded-full" />
            <Skeleton className="h-6 w-24 rounded-full" />
            <Skeleton className="h-6 w-40" />
          </div>
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-24 rounded-[10px]" />
          <Skeleton className="h-9 w-36 rounded-[10px]" />
        </div>
      </div>
      <div className="card mb-8 p-5">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-3.5 w-40" />
          <Skeleton className="h-8 w-32 rounded-[10px]" />
        </div>
        <Skeleton className="mt-3 h-4 w-2/3" />
      </div>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <div>
          <Seccion ancho="w-36" />
          <Skeleton className="aspect-[4/5] w-full rounded-xl" />
          <div className="mt-3 flex gap-2">
            {n(4).map((i) => <Skeleton key={i} className="h-14 w-11 rounded-md" />)}
          </div>
        </div>
        <div className="space-y-5">
          <Seccion ancho="w-32" />
          <Campo />
          <Campo alto="h-40" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo />
            <Campo />
          </div>
          <Seccion ancho="w-28" />
          {n(2).map((i) => (
            <div key={i} className="card space-y-3 p-4">
              <Skeleton className="h-4 w-1/3" />
              <Campo />
            </div>
          ))}
        </div>
      </div>
    </Cargando>
  );
}

/** Calendario: barra de proponer semana y la cuadrícula del mes. */
export function EsqueletoCalendario() {
  return (
    <Cargando>
      <Titulo ancho="w-56" sub={false} />
      <div className="mb-5 flex gap-2">
        <Skeleton className="h-9 w-32 rounded-[10px]" />
        <Skeleton className="h-9 w-44 rounded-[10px]" />
      </div>
      <div className="card mb-6 flex items-center justify-between gap-3 p-4">
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-9 w-36 rounded-[10px]" />
      </div>
      <div className="overflow-x-auto">
        <div className="card min-w-[760px] overflow-hidden">
          <div className="grid grid-cols-7 border-b border-line bg-[#f5f3ec]">
            {n(7).map((i) => (
              <div key={i} className="px-2 py-2.5"><Skeleton className="h-3 w-8" /></div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {n(35).map((i) => (
              <div key={i} className="min-h-28 border-b border-r border-line p-2">
                <Skeleton className="h-3 w-5" />
                {i % 3 === 1 && <Skeleton className="mt-2 h-10 w-full rounded-lg" />}
                {i % 5 === 2 && <Skeleton className="mt-1.5 h-10 w-full rounded-lg" />}
              </div>
            ))}
          </div>
        </div>
      </div>
    </Cargando>
  );
}

/** Propuesta de semana: acciones y un post por día. */
export function EsqueletoPropuesta() {
  return (
    <Cargando>
      <Titulo ancho="w-72" />
      <div className="mb-6 flex gap-2">
        <Skeleton className="h-9 w-48 rounded-[10px]" />
        <Skeleton className="h-9 w-40 rounded-[10px]" />
      </div>
      {n(4).map((d) => (
        <div key={d} className="mb-6">
          <Seccion ancho="w-36" />
          <FilaPost />
        </div>
      ))}
    </Cargando>
  );
}

/** Topics: formulario para agregar y la lista de temas. */
export function EsqueletoTopics() {
  return (
    <Cargando>
      <Titulo ancho="w-36" sub={false} />
      <Seccion />
      <div className="card mb-10 space-y-4 p-5">
        <Campo />
        <Skeleton className="h-9 w-28 rounded-[10px]" />
      </div>
      <Seccion ancho="w-32" />
      <div className="space-y-3">
        {n(4).map((i) => (
          <div key={i} className="card space-y-3 p-4">
            <div className="flex gap-2">
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
            <div className="flex gap-2 pt-1">
              {n(3).map((k) => <Skeleton key={k} className="h-8 w-24 rounded-[10px]" />)}
            </div>
          </div>
        ))}
      </div>
    </Cargando>
  );
}

/** Anuncios: formulario de uno nuevo y la cuadrícula de anuncios con su imagen. */
export function EsqueletoAnuncios() {
  return (
    <Cargando>
      <Titulo ancho="w-44" />
      <Seccion ancho="w-36" />
      <div className="card mb-10 space-y-4 p-5">
        <Campo />
        <Campo alto="h-20" />
      </div>
      <Seccion ancho="w-28" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {n(6).map((i) => (
          <div key={i} className="card overflow-hidden">
            <Skeleton className="aspect-square w-full rounded-none" />
            <div className="space-y-2 p-4">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    </Cargando>
  );
}

/** Referencias: subir y la cuadrícula de imágenes. */
export function EsqueletoReferencias() {
  return (
    <Cargando>
      <Titulo ancho="w-52" />
      <Skeleton className="mb-10 h-28 w-full rounded-2xl" />
      <Seccion ancho="w-28" />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {n(8).map((i) => (
          <div key={i} className="card overflow-hidden">
            <Skeleton className="aspect-[4/5] w-full rounded-none" />
            <div className="space-y-2 p-3">
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-3 w-3/4" />
            </div>
          </div>
        ))}
      </div>
    </Cargando>
  );
}

/** Resultados: totales por red y la lista de lo publicado. */
export function EsqueletoResultados() {
  return (
    <Cargando>
      <Titulo ancho="w-48" />
      <div className="mb-10 grid gap-4 sm:grid-cols-3">
        {n(3).map((i) => (
          <div key={i} className="card p-5">
            <Skeleton className="h-5 w-24 rounded-full" />
            <Skeleton className="mt-4 h-8 w-20" />
            <Skeleton className="mt-2 h-3 w-28" />
          </div>
        ))}
      </div>
      <Seccion ancho="w-56" />
      <div className="card divide-y divide-line">
        {n(5).map((i) => (
          <div key={i} className="flex items-center gap-4 px-4 py-3">
            <Skeleton className="h-12 w-10 shrink-0 rounded-md" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
            </div>
            <Skeleton className="h-6 w-16" />
          </div>
        ))}
      </div>
    </Cargando>
  );
}

/** Cuentas: una tarjeta por red con la cuenta conectada. */
export function EsqueletoCuentas() {
  return (
    <Cargando>
      <Titulo ancho="w-40" />
      {n(3).map((s) => (
        <div key={s} className="mb-8">
          <Seccion ancho="w-32" />
          <div className="card divide-y divide-line">
            {n(2).map((i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-4">
                <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-56 max-w-full" />
                </div>
                <Skeleton className="h-8 w-28 rounded-[10px]" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </Cargando>
  );
}

/** Ajustes (y Marca y redes): secciones con campos de formulario. */
export function EsqueletoAjustes({ secciones = 3 }: { secciones?: number }) {
  return (
    <Cargando>
      <Titulo ancho="w-40" />
      {n(secciones).map((s) => (
        <div key={s} className="mb-10">
          <Seccion ancho={s % 2 ? "w-28" : "w-44"} />
          <div className="card space-y-4 p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo />
              <Campo />
            </div>
            <Campo alto={s === 0 ? "h-24" : "h-9"} />
            <Skeleton className="h-9 w-28 rounded-[10px]" />
          </div>
        </div>
      ))}
    </Cargando>
  );
}

/** Menú lateral mientras llegan las marcas (escritorio) y su barra de arriba (celular). */
export function EsqueletoSidebar() {
  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 border-r border-line bg-[#f5f3ec] lg:block" aria-busy="true" aria-label="Menú">
        <span className="sr-only">Cargando…</span>
        <div className="flex h-full flex-col gap-6 px-3 py-5" aria-hidden>
          <div className="flex items-center gap-2.5 px-3">
            <Skeleton className="h-[26px] w-[26px] rounded-lg" />
            <Skeleton className="h-6 w-28" />
          </div>
          <div className="px-0">
            <Skeleton className="mx-3 mb-2 h-2.5 w-12" />
            <Skeleton className="h-9 w-full rounded-lg" />
          </div>
          <div className="space-y-1">
            {n(8).map((i) => (
              <div key={i} className="flex items-center gap-3 px-3 py-2">
                <Skeleton className="h-4 w-4 rounded" />
                <Skeleton className={`h-3.5 ${["w-24", "w-20", "w-14", "w-16"][i % 4]}`} />
              </div>
            ))}
          </div>
          <div className="mt-auto space-y-1 border-t border-line pt-4">
            {n(4).map((i) => (
              <div key={i} className="flex items-center gap-3 px-3 py-2">
                <Skeleton className="h-4 w-4 rounded" />
                <Skeleton className="h-3.5 w-24" />
              </div>
            ))}
          </div>
        </div>
      </aside>
      <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-bg/95 px-4 py-3 lg:hidden" aria-hidden>
        <Skeleton className="h-9 w-9 rounded-[10px]" />
        <Skeleton className="h-5 w-28" />
      </div>
    </>
  );
}
