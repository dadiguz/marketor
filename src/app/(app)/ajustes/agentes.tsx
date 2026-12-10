"use client";

import { useActionState } from "react";
import { crearLlaveAgente, revocarLlaveAgente } from "@/app/actions";
import { ActionButton, CopyButton } from "@/components/client";
import { Avatar } from "@/components/persona";
import { Badge } from "@/components/ui";
import { Info } from "@/components/info";

export type LlaveVista = {
  id: number;
  prefijo: string;
  permisos: string[];
  creada: string;
  ultimoUso: string | null;
  revocada: boolean;
  agente: string;
  creador: { nombre: string; foto: string; tipo: string } | null;
};

/** Agentes: una llave por agente para usar la API (/api/v1). La llave completa se ve una sola vez. */
export function Agentes({ llaves }: { llaves: LlaveVista[] }) {
  const [state, action, pending] = useActionState(crearLlaveAgente, null);
  return (
    <div className="space-y-4">
      {state?.llave ? (
        <div className="rounded-xl border border-accent bg-accent-soft/40 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all font-mono text-xs">{state.llave}</code>
            <CopyButton text={state.llave} className="btn btn-sm" />
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => window.location.reload()}>
              Listo
            </button>
          </div>
          <p className="mt-2 text-xs text-ink-2">Cópiala ahora: no se vuelve a mostrar. El agente la manda como <code className="font-mono">Authorization: Bearer …</code></p>
        </div>
      ) : (
        <form action={action} className="flex flex-wrap items-center gap-3">
          <label className="sr-only" htmlFor="agente">Nombre del agente</label>
          <input id="agente" name="agente" placeholder="Nombre del agente" className="input w-48" required minLength={2} maxLength={40} />
          <label className="flex items-center gap-1.5 text-sm text-ink-2">
            <input type="checkbox" checked disabled className="accent-[var(--accent)]" /> Leer
          </label>
          <label className="flex items-center gap-1.5 text-sm text-ink-2">
            <input type="checkbox" name="escribir" defaultChecked className="accent-[var(--accent)]" /> Escribir
          </label>
          <label className="flex items-center gap-1.5 text-sm text-ink-2">
            <input type="checkbox" name="publicar" className="accent-[var(--accent)]" /> Puede publicar en redes
            <Info>Sin este permiso, nada de lo que haga el agente sale en una red sin que una persona intervenga: no puede publicar, ni aprobar donde la marca publica sola, y lo que genera queda en borrador.</Info>
          </label>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? "Creando…" : "Crear llave"}
          </button>
          {state?.error && <p className="w-full text-sm text-bad">{state.error}</p>}
        </form>
      )}
      {llaves.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {llaves.map((k) => (
            <li key={k.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 text-sm ${k.revocada ? "opacity-50" : ""}`}>
              <Avatar nombre={k.agente} tipo="bot" size={22} />
              <span className="min-w-0 flex-1 truncate font-medium">{k.agente}</span>
              <code className="font-mono text-xs text-ink-2">{k.prefijo}…</code>
              {k.permisos.includes("publicar") ? <Badge tone="warn">Puede publicar</Badge> : <span className="text-xs text-ink-3">{k.permisos.join(" · ")}</span>}
              <span className="flex items-center gap-1 text-xs text-ink-3" title={`Creada ${k.creada}`}>
                {k.creador ? (
                  <>
                    <Avatar nombre={k.creador.nombre} foto={k.creador.foto} tipo={k.creador.tipo} size={16} /> {k.creador.nombre}
                  </>
                ) : (
                  "—"
                )}
              </span>
              <span className="w-32 text-right text-xs text-ink-3">{k.revocada ? "Revocada" : k.ultimoUso ? `Usada ${k.ultimoUso}` : "Sin uso"}</span>
              {!k.revocada && (
                <ActionButton action={revocarLlaveAgente.bind(null, k.id)} className="btn btn-quiet btn-sm" confirm={`¿Revocar la llave ${k.prefijo}… de ${k.agente}? El agente deja de poder entrar con ella.`}>
                  Revocar
                </ActionButton>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
