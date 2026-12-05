"use client";

import { conectarCuenta, elegirCuenta } from "@/app/actions";
import { FormMessage, StatefulForm } from "./client";
import { Info } from "./info";

/** Pasos para sacar los tres datos de Meta. Van en un ⓘ: solo se leen la primera vez. */
export function PasosMeta() {
  return (
    <Info label="Cómo conseguir estos datos">
      <ol className="list-decimal space-y-1.5 pl-4">
        <li>En developers.facebook.com/apps crea una app de tipo Negocio; en Configuración → Básica copia el App ID y el App Secret.</li>
        <li>Pon la app en modo Live: en modo desarrollo los posts solo los ven quienes tienen un rol en la app.</li>
        <li>
          En el Explorador de la Graph API genera un token de usuario con <code className="font-mono">pages_show_list, pages_read_engagement, pages_manage_posts, instagram_basic, instagram_content_publish</code>
          {" "}(y <code className="font-mono">business_management</code> si la página es de un portafolio comercial).
        </li>
        <li>Elige las páginas y sus cuentas de Instagram (profesionales, vinculadas a la página).</li>
      </ol>
    </Info>
  );
}

/** Conecta las páginas que administra un token. Con slug, si es una sola, queda asignada a esa marca. */
export function ConectarCuentaForm({ slug = null }: { slug?: string | null }) {
  return (
    <StatefulForm action={conectarCuenta.bind(null, slug)} className="space-y-3">
      {(state, pending) => (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="appId">App ID <PasosMeta /></label>
              <input id="appId" name="appId" className="input font-mono" autoComplete="off" inputMode="numeric" required />
            </div>
            <div>
              <label className="label" htmlFor="appSecret">App Secret</label>
              <input id="appSecret" name="appSecret" type="password" className="input font-mono" autoComplete="off" required />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="token">Token de usuario</label>
            <input id="token" name="token" type="password" className="input font-mono" autoComplete="off" required />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button className="btn btn-primary" disabled={pending}>{pending ? "Conectando…" : "Conectar"}</button>
            <FormMessage state={state} />
          </div>
        </>
      )}
    </StatefulForm>
  );
}

/** Qué cuenta usa la marca: una de las conectadas o ninguna. */
export function ElegirCuentaForm({ slug, cuentas, actual }: { slug: string; cuentas: { id: number; nombre: string; ig: string | null }[]; actual: number | null }) {
  return (
    <StatefulForm action={elegirCuenta.bind(null, slug)} className="flex flex-wrap items-end gap-3">
      {(state, pending) => (
        <>
          <div className="min-w-0 flex-1 basis-64">
            <label className="label" htmlFor="cuenta">Cuenta que usa esta marca</label>
            <select id="cuenta" name="cuenta" className="select" defaultValue={actual ?? ""}>
              <option value="">Ninguna (publicar a mano)</option>
              {cuentas.map((c) => (
                <option key={c.id} value={c.id}>{c.nombre}{c.ig ? ` · @${c.ig}` : " · sin Instagram"}</option>
              ))}
            </select>
          </div>
          <button className="btn" disabled={pending}>{pending ? "Guardando…" : "Usar esta cuenta"}</button>
          <FormMessage state={state} />
        </>
      )}
    </StatefulForm>
  );
}
