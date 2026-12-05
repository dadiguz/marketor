import { Suspense } from "react";
import { io } from "next/cache";
import { listarCuentas } from "@/lib/meta";
import { PageTitle, Section, Empty, Badge } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { Persona } from "@/components/persona";
import { ConectarCuentaForm } from "@/components/cuentas";
import { probarCuentaDe, quitarCuentaDe } from "@/app/actions";

async function Contenido() {
  await io();
  const cuentas = await listarCuentas();
  return (
    <>
      <PageTitle>Cuentas</PageTitle>
      <Section title={`Facebook e Instagram (${cuentas.length})`}>
        {cuentas.length === 0 ? (
          <Empty>Todavía no hay cuentas conectadas.</Empty>
        ) : (
          <ul className="card divide-y divide-line">
            {cuentas.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-4 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1 basis-64">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{c.nombre}</span>
                    {c.ig_usuario ? <Badge tone="accent">@{c.ig_usuario}</Badge> : <Badge>Sin Instagram</Badge>}
                    {c.ultimo_error && <Badge tone="bad">No responde</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-ink-2">{c.marcas ? `La usa: ${c.marcas}` : "Ninguna marca la usa todavía"}</p>
                  {c.ultimo_error && <p className="mt-1 text-xs text-bad">{c.ultimo_error}</p>}
                </div>
                {c.creador_nombre && <span className="text-xs"><Persona nombre={c.creador_nombre} foto={c.creador_foto} accion="la conectó" size={18} /></span>}
                <div className="flex gap-2">
                  <ActionButton action={probarCuentaDe.bind(null, c.id)} className="btn btn-sm" pendingLabel="Probando…">Probar</ActionButton>
                  <ActionButton action={quitarCuentaDe.bind(null, c.id)} className="btn btn-sm btn-quiet" confirm={`¿Quitar la cuenta “${c.nombre}”? Se borran sus tokens.`}>Quitar</ActionButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Conectar una cuenta">
        <div className="card p-5">
          <ConectarCuentaForm />
        </div>
      </Section>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<p className="text-sm text-ink-3">Cargando…</p>}>
      <Contenido />
    </Suspense>
  );
}
