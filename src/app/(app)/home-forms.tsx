"use client";

import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { crearMarca } from "@/app/actions";
import { FormMessage, StatefulForm } from "@/components/client";
import { toast } from "@/components/toaster";

export function NuevaMarcaForm({ cuentas = [] }: { cuentas?: { id: number; nombre: string; ig: string | null }[] }) {
  return (
    <StatefulForm action={crearMarca} className="flex flex-wrap items-start gap-2">
      {(state, pending) => (
        <>
          <label className="sr-only" htmlFor="nombre">Nombre de la marca</label>
          <input id="nombre" name="nombre" className="input min-w-0 flex-1" placeholder="Nombre de la marca" required />
          {cuentas.length > 0 && (
            <>
              <label className="sr-only" htmlFor="cuenta-nueva">Cuenta de Facebook e Instagram</label>
              <select id="cuenta-nueva" name="cuenta" className="select w-64 max-w-full" defaultValue="">
                <option value="">Sin cuenta de redes (o conectar después)</option>
                {cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.ig ? ` · @${c.ig}` : ""}</option>)}
              </select>
            </>
          )}
          <button className="btn btn-primary" disabled={pending}>{pending ? "Creando…" : "Crear marca"}</button>
          <div className="w-full"><FormMessage state={state} /></div>
        </>
      )}
    </StatefulForm>
  );
}

export function ImportarMarcaForm() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-wrap items-center gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const f = input.current?.files?.[0];
        if (!f) return toast("Elige el archivo de la marca.", "error");
        start(async () => {
          const fd = new FormData();
          fd.append("archivo", f);
          const r = await fetch("/api/marcas/importar", { method: "POST", body: fd })
            .then((x) => x.json())
            .catch(() => ({ error: "No se pudo subir el archivo." }));
          if (r.error) return toast(r.error, "error");
          toast(r.nueva ? `Marca importada con ${r.archivos} archivo(s).` : `Marca actualizada con ${r.archivos} archivo(s). Sus posts se conservaron.`);
          router.push(`/marcas/${r.slug}`);
          router.refresh();
        });
      }}
    >
      <label className="sr-only" htmlFor="archivo-marca">Paquete de marca (.zip) o marca.md</label>
      <input ref={input} id="archivo-marca" type="file" accept=".zip,.md,application/zip,text/markdown,text/plain" className="text-sm file:mr-3 file:rounded-lg file:border file:border-line-strong file:bg-surface file:px-3 file:py-1.5 file:text-sm" required />
      <button className="btn" disabled={pending}>{pending ? "Importando…" : "Importar marca"}</button>
      <a href="/api/plantilla-marca" className="text-sm text-ink-2 underline underline-offset-4 hover:text-ink">Descargar plantilla marca.md</a>
    </form>
  );
}
