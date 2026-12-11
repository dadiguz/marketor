"use client";

import { useState } from "react";
import { borrarAppLinkedIn, conectarCuenta, elegirCuenta, guardarAppLinkedIn, usarCuentaEn } from "@/app/actions";
import { ActionButton, CopyButton, FormMessage, StatefulForm } from "./client";
import { Info } from "./info";

/** Permisos del token de usuario de Meta: para publicar y, aparte, para leer las estadísticas. */
export const PERMISOS_PUBLICAR_META = ["pages_show_list", "pages_read_engagement", "pages_manage_posts", "instagram_basic", "instagram_content_publish"];
export const PERMISOS_ESTADISTICAS_META = ["read_insights", "instagram_manage_insights"];

/** Pasos para sacar los tres datos de Meta. Van en un ⓘ: solo se leen la primera vez. */
export function PasosMeta() {
  return (
    <Info label="Cómo conseguir estos datos">
      <ol className="list-decimal space-y-1.5 pl-4">
        <li>En developers.facebook.com/apps crea una app de tipo Negocio; en Configuración → Básica copia el App ID y el App Secret.</li>
        <li>Pon la app en modo Live: en modo desarrollo los posts solo los ven quienes tienen un rol en la app.</li>
        <li>
          En el Explorador de la Graph API (developers.facebook.com/tools/explorer) elige tu app en “Meta App”, en “User or Page” elige “Get User Access Token” y, en “Permissions”, agrega uno por uno:{" "}
          <code className="font-mono">{[...PERMISOS_PUBLICAR_META, ...PERMISOS_ESTADISTICAS_META].join(", ")}</code>
          {" "}(y <code className="font-mono">business_management</code> si la página es de un portafolio comercial). Pulsa “Generate Access Token”.
        </li>
        <li>Elige las páginas y sus cuentas de Instagram (profesionales, vinculadas a la página).</li>
      </ol>
    </Info>
  );
}

/** Qué permisos pide el token, a la vista (no solo en el ⓘ): los de publicar y los de estadísticas. */
export function PermisosMeta() {
  return (
    <div className="rounded-lg bg-bg px-3 py-2.5 text-xs text-ink-2" data-permisos-meta>
      <p>
        <span className="font-medium text-ink">Permisos del token de usuario.</span> Para publicar:{" "}
        <code className="font-mono">{PERMISOS_PUBLICAR_META.join(", ")}</code>. Para las estadísticas (alcance, vistas y clics):{" "}
        <code className="font-mono">read_insights</code> (Facebook) e <code className="font-mono">instagram_manage_insights</code> (Instagram).
      </p>
      <p className="mt-1">
        Se piden en el Explorador de la Graph API: “Get User Access Token” → “Permissions” → agrega cada uno → “Generate Access Token”. Si la cuenta ya estaba conectada sin ellos, genera un token nuevo con todos y vuelve a conectarla aquí (se actualiza la misma cuenta). “Probar” dice si el token tiene <code className="font-mono">read_insights</code>.
      </p>
    </div>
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
          <PermisosMeta />
          <div className="flex flex-wrap items-center gap-4">
            <button className="btn btn-primary" disabled={pending}>{pending ? "Conectando…" : "Conectar"}</button>
            <FormMessage state={state} />
          </div>
        </>
      )}
    </StatefulForm>
  );
}

/** Qué cuenta usa la marca para un proveedor: una de las conectadas o ninguna. */
export function ElegirCuentaForm({
  slug, cuentas, actual, proveedor = "meta",
}: { slug: string; cuentas: { id: number; nombre: string; ig?: string | null; detalle?: string }[]; actual: number | null; proveedor?: "meta" | "linkedin" }) {
  const id = `cuenta-${proveedor}`;
  return (
    <StatefulForm action={elegirCuenta.bind(null, slug, proveedor)} className="flex flex-wrap items-end gap-3">
      {(state, pending) => (
        <>
          <div className="min-w-0 flex-1 basis-64">
            <label className="label" htmlFor={id}>{proveedor === "linkedin" ? "Cuenta de LinkedIn que usa esta marca" : "Cuenta que usa esta marca"}</label>
            {/* key: al cambiar la cuenta asignada, el selector se vuelve a montar con ella. React reinicia el formulario
                después de la acción (y el navegador restaura selects al recargar): sin esto volvía a "Ninguna". */}
            <select key={actual ?? "ninguna"} id={id} name="cuenta" className="select" defaultValue={actual ?? ""} autoComplete="off">
              <option value="">Ninguna (publicar a mano)</option>
              {cuentas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                  {proveedor === "linkedin" ? (c.detalle ? ` · ${c.detalle}` : "") : c.ig ? ` · @${c.ig}` : " · sin Instagram"}
                </option>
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

/* ---------- LinkedIn ---------- */

/** Pasos en LinkedIn Developers. */
export function PasosLinkedIn({ redireccion }: { redireccion: string }) {
  return (
    <Info label="Cómo crear la app de LinkedIn">
      <ol className="list-decimal space-y-1.5 pl-4">
        <li>En linkedin.com/developers/apps crea una app ligada a una página de empresa (la verifica un administrador de esa página).</li>
        <li>En Products agrega “Sign In with LinkedIn using OpenID Connect” y “Share on LinkedIn”. Para publicar en páginas de empresa, pide también “Community Management API”.</li>
        <li>En Auth, en “Authorized redirect URLs”, agrega exactamente <code className="break-all font-mono">{redireccion}</code>.</li>
        <li>Copia de Auth el Client ID y el Primary Client Secret y pégalos aquí.</li>
      </ol>
    </Info>
  );
}

/** Client ID y Client Secret de la app de LinkedIn, y la URL de redirección que hay que registrar. */
export function AppLinkedInForm({ redireccion, clientId, conSecreto, entorno }: { redireccion: string; clientId: string | null; conSecreto: boolean; entorno: boolean }) {
  const lista = !!clientId && conSecreto;
  return (
    <div className="space-y-4">
      <div>
        <p className="label">URL de redirección <PasosLinkedIn redireccion={redireccion} /></p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="min-w-0 flex-1 break-all rounded-lg border border-line bg-bg px-3 py-2 font-mono text-xs" data-testid="linkedin-redirect">{redireccion}</code>
          <CopyButton text={redireccion} label="Copiar" className="btn btn-sm" />
        </div>
        <p className="mt-1 text-xs text-ink-2">Regístrala tal cual en tu app de LinkedIn (pestaña Auth → Authorized redirect URLs).</p>
      </div>
      {entorno ? (
        <p className="text-sm text-ink-2">Las credenciales vienen del entorno (LINKEDIN_CLIENT_ID y LINKEDIN_CLIENT_SECRET). Client ID: <code className="font-mono">{clientId ?? "falta"}</code>{conSecreto ? "" : " · falta el Client Secret"}.</p>
      ) : (
        <StatefulForm action={guardarAppLinkedIn} className="space-y-3">
          {(state, pending) => (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="li-client-id">Client ID</label>
                  <input id="li-client-id" name="clientId" className="input font-mono" autoComplete="off" defaultValue={clientId ?? ""} required />
                </div>
                <div>
                  <label className="label" htmlFor="li-client-secret">Client Secret</label>
                  <input id="li-client-secret" name="clientSecret" type="password" className="input font-mono" autoComplete="off" placeholder={conSecreto ? "Guardado: pega otro para reemplazarlo" : ""} required />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button className="btn" disabled={pending}>{pending ? "Guardando…" : lista ? "Reemplazar credenciales" : "Guardar credenciales"}</button>
                {lista && <ActionButton action={borrarAppLinkedIn} className="btn btn-quiet" confirm="¿Borrar el Client ID y el Client Secret de LinkedIn? Las cuentas conectadas no podrán renovar su token.">Borrar credenciales</ActionButton>}
                <FormMessage state={state} />
              </div>
            </>
          )}
        </StatefulForm>
      )}
    </div>
  );
}

/** Lleva a LinkedIn para autorizar. Con la casilla, pide también las páginas de empresa. */
export function ConectarLinkedIn({ listo, etiqueta = "Conectar LinkedIn" }: { listo: boolean; etiqueta?: string }) {
  return (
    <form method="get" action="/api/linkedin/conectar" className="flex flex-wrap items-center gap-4">
      <button className="btn btn-primary" disabled={!listo}>{etiqueta}</button>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="paginas" value="1" className="accent-[var(--accent)]" disabled={!listo} />
        <span>También páginas de empresa</span>
        <Info>Pide permiso para publicar en las páginas que administras. Necesita que tu app tenga aprobado “Community Management API”; si no, LinkedIn rechaza la conexión y puedes conectar solo el perfil.</Info>
      </label>
      {!listo && <span className="text-sm text-ink-2">Primero guarda el Client ID y el Client Secret.</span>}
    </form>
  );
}

/**
 * Para una cuenta que ninguna marca usa: "Usar en {marca}". Con una sola marca es un botón; con varias, un selector.
 * Si la marca ya usa otra cuenta de ese proveedor, se dice cuál reemplaza.
 */
export function UsarEnMarca({ cuentaId, marcas }: { cuentaId: number; marcas: { slug: string; nombre: string; actual: string | null }[] }) {
  const [slug, setSlug] = useState(marcas.find((m) => !m.actual)?.slug ?? marcas[0]?.slug ?? "");
  if (!marcas.length) return null;
  const elegida = marcas.find((m) => m.slug === slug) ?? marcas[0];
  return (
    <span className="mt-2 flex flex-wrap items-center gap-2" data-usar-en>
      {marcas.length > 1 && (
        <>
          <label htmlFor={`usar-${cuentaId}`} className="sr-only">Marca que usará la cuenta</label>
          <select id={`usar-${cuentaId}`} className="input w-auto py-1 pr-8 text-sm" value={elegida.slug} onChange={(e) => setSlug(e.target.value)}>
            {marcas.map((m) => (
              <option key={m.slug} value={m.slug}>{m.nombre}{m.actual ? ` (hoy usa ${m.actual})` : ""}</option>
            ))}
          </select>
        </>
      )}
      <ActionButton
        action={usarCuentaEn.bind(null, cuentaId, elegida.slug)}
        className="btn btn-sm"
        pendingLabel="Asignando…"
        confirm={elegida.actual ? `${elegida.nombre} hoy usa “${elegida.actual}”. ¿Cambiarla por esta cuenta? Su publicación automática queda apagada.` : undefined}
      >
        Usar en {elegida.nombre}
      </ActionButton>
    </span>
  );
}
