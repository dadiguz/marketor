"use client";

import { crearPostManual } from "@/app/actions";
import { FormMessage, StatefulForm } from "@/components/client";

export function PostEnBlanco({ slug, redes }: { slug: string; redes: { red: string; nombre: string }[] }) {
  return (
    <StatefulForm action={crearPostManual.bind(null, slug)} className="flex flex-wrap items-center gap-2">
      {(state, pending) => (
        <>
          <label className="sr-only" htmlFor="red-nueva">Red del post nuevo</label>
          <select id="red-nueva" name="red" className="select w-40">
            {redes.map((r) => <option key={r.red} value={r.red}>{r.nombre}</option>)}
          </select>
          <button className="btn" disabled={pending}>{pending ? "Creando…" : "Crear post en blanco"}</button>
          <FormMessage state={state} />
        </>
      )}
    </StatefulForm>
  );
}
