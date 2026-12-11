"use client";

import { useActionState, useEffect, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { FormState } from "@/app/actions";
import { toast } from "./toaster";
import { avisarTarea } from "./tareas";

/** Botón que llama una acción del servidor con argumentos y muestra el resultado. */
export function ActionButton({
  action,
  children,
  className = "btn",
  confirm,
  pendingLabel = "…",
  tutorial,
}: {
  action: () => Promise<FormState | void>;
  tutorial?: string;
  children: ReactNode;
  className?: string;
  confirm?: string;
  pendingLabel?: string;
}) {
  const [pending, start] = useTransition();
  return (
    <span className="inline-flex flex-col items-start gap-1" data-tutorial={tutorial}>
      <button
        type="button"
        className={className}
        disabled={pending}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          start(async () => {
            const r = (await action()) ?? null;
            avisarTarea();
            // Todo va a un aviso que se puede cerrar.
            if (r?.message) toast(r.message, "ok", r.enlace);
            if (r?.error) toast(r.error, "error");
          });
        }}
      >
        {pending ? pendingLabel : children}
      </button>
    </span>
  );
}

/** Formulario con estado (errores y avisos en línea). */
export function StatefulForm({
  action,
  children,
  className,
  tutorial,
}: {
  action: (s: FormState, fd: FormData) => Promise<FormState>;
  children: (state: FormState, pending: boolean) => ReactNode;
  className?: string;
  /** Punto de anclaje del tutorial guiado. */
  tutorial?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  // Si la acción dejó un trabajo en segundo plano, el aviso flotante lo muestra de inmediato.
  useEffect(() => {
    if (state) avisarTarea();
  }, [state]);
  return (
    <form action={formAction} className={className} data-tutorial={tutorial}>
      {children(state, pending)}
    </form>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  if (!state) return null;
  if (state.error) return <p className="text-sm text-bad">{state.error}</p>;
  if (state.message) return <p className="text-sm text-ok">{state.message}</p>;
  return null;
}

export function CopyButton({ text, label = "Copiar", className = "btn" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? "Copiado" : label}
    </button>
  );
}

/** Refresca la vista mientras algo se está generando. */
export function AutoRefresh({ seconds = 5 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}

/**
 * Sube archivos a una ruta de la app. Acepta arrastrar y soltar, y también un botón para elegirlos
 * (así se puede usar sin arrastrar).
 */
export function Subir({
  url,
  campos,
  accept,
  multiple = true,
  label,
  ayuda,
  compacto,
}: {
  url: string;
  campos: Record<string, string>;
  accept: string;
  multiple?: boolean;
  label: string;
  ayuda?: string;
  compacto?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [sobre, setSobre] = useState(false);
  const subir = (files: File[]) => {
    if (!files.length) return;
    start(async () => {
      const fd = new FormData();
      for (const [k, v] of Object.entries(campos)) fd.append(k, v);
      for (const f of files) fd.append("archivos", f);
      const r = await fetch(url, { method: "POST", body: fd })
        .then((x) => x.json())
        .catch(() => ({ error: "No se pudo subir." }));
      if (r.error) toast(r.error, "error");
      else {
        if (r.guardados) toast(`${r.guardados} archivo(s) subido(s).`);
        if (r.rechazados?.length) toast(`No se aceptaron: ${r.rechazados.join(", ")}`, "error");
        router.refresh();
      }
    });
  };
  const input = (
    <input
      type="file"
      accept={accept}
      multiple={multiple}
      className="sr-only"
      disabled={pending}
      onChange={(e) => {
        subir([...(e.target.files ?? [])]);
        e.target.value = "";
      }}
    />
  );
  if (compacto) return <label className="btn btn-sm cursor-pointer">{pending ? "Subiendo…" : label}{input}</label>;
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setSobre(true);
      }}
      onDragLeave={() => setSobre(false)}
      onDrop={(e) => {
        e.preventDefault();
        setSobre(false);
        subir([...e.dataTransfer.files]);
      }}
      className={`flex flex-col items-center gap-3 rounded-xl border border-dashed px-5 py-8 text-center text-sm ${sobre ? "border-accent bg-accent-soft" : "border-line-strong"}`}
    >
      <p className="text-ink-2">{pending ? "Subiendo…" : (ayuda ?? "Arrastra los archivos aquí o elígelos con el botón.")}</p>
      <label className="btn btn-primary cursor-pointer">{label}{input}</label>
    </div>
  );
}

/** Comentario sobre una lámina: Claude la rehace con lo que se le pide y las demás no cambian. */
export function Corregir({ action, n }: { action: (s: FormState, fd: FormData) => Promise<FormState>; n: number }) {
  const [state, formAction, pending] = useActionState(action, null);
  useEffect(() => {
    if (state) avisarTarea();
  }, [state]);
  return (
    <form action={formAction} className="mt-2 space-y-2" data-tutorial="corregir-lamina">
      <label className="block text-xs font-medium text-ink-2" htmlFor={`comentario-${n}`}>¿Qué le cambiarías a la lámina {n}?</label>
      <div className="flex flex-wrap items-start gap-2">
        <textarea
          id={`comentario-${n}`}
          name="comentario"
          rows={2}
          maxLength={1000}
          required
          minLength={3}
          placeholder="Ej. No me gustó, haz otra con la misma información. O: otra foto, título más corto."
          className="input min-w-0 flex-1 basis-64"
          readOnly={pending}
        />
        <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? "Enviando…" : `Corregir lámina ${n}`}</button>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

/**
 * Vista previa de un post: una lámina grande y las demás como miniaturas, para no tener que bajar por
 * todas. El comentario de "Corregir" es de la lámina que se está viendo.
 */
export function Visor({ imagenes, corregir }: { imagenes: string[]; corregir?: ((s: FormState, fd: FormData) => Promise<FormState>)[] }) {
  const [elegida, setElegida] = useState(0);
  const i = Math.min(elegida, imagenes.length - 1);
  const varias = imagenes.length > 1;
  return (
    <div data-tutorial="visor">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={imagenes[i]} alt={`Lámina ${i + 1} del post`} className="mx-auto block max-h-[62vh] w-auto max-w-full rounded-xl border border-line" />
      {varias && (
        <>
          <div className="mt-3 flex items-center justify-between gap-3">
            <button type="button" className="btn btn-sm" disabled={i === 0} onClick={() => setElegida(i - 1)}>← Anterior</button>
            <span className="text-sm text-ink-2" aria-live="polite">Lámina {i + 1} de {imagenes.length}</span>
            <button type="button" className="btn btn-sm" disabled={i === imagenes.length - 1} onClick={() => setElegida(i + 1)}>Siguiente →</button>
          </div>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {imagenes.map((src, k) => (
              <button key={k} type="button" onClick={() => setElegida(k)} aria-label={`Ver lámina ${k + 1}`} aria-current={k === i ? "true" : undefined} className={`w-14 overflow-hidden rounded-md border-2 ${k === i ? "border-accent" : "border-line opacity-70 hover:opacity-100"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" className="block w-full" />
              </button>
            ))}
          </div>
        </>
      )}
      {corregir?.[i] && <Corregir key={i} action={corregir[i]} n={i + 1} />}
    </div>
  );
}
