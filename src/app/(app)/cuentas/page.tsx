import { EsqueletoCuentas } from "@/components/skeleton";
import { Suspense } from "react";
import { headers } from "next/headers";
import { io } from "next/cache";
import { listarCuentas, marcasYSusCuentas, PROVEEDORES, type Cuenta } from "@/lib/cuentas";
import { AVISO_DIAS, diasRestantes, estadoCredenciales, redireccionDe, seRenueva } from "@/lib/linkedin";
import { PageTitle, Section, Empty, Badge } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { Avatar, Persona } from "@/components/persona";
import { AppLinkedInForm, ConectarCuentaForm, ConectarLinkedIn, UsarEnMarca } from "@/components/cuentas";
import { probarCuentaDe, quitarCuentaDe } from "@/app/actions";

/** Lo que pasó al volver de LinkedIn (?linkedin=…). Textos fijos: la dirección no puede inyectar mensajes. */
function avisoLinkedIn(sp: Record<string, string | string[] | undefined>): { tono: "ok" | "bad" | "warn"; texto: string; soloPerfil?: boolean } | null {
  const q = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const codigo = q("codigo").replace(/[^a-z_]/gi, "");
  const n = Number(q("n")) || 0;
  switch (q("linkedin")) {
    case "ok":
      return { tono: "ok", texto: `LinkedIn conectado: ${n === 1 ? "1 cuenta" : `${n} cuentas`}.${q("ninguna") ? " No administras ninguna página de empresa: quedó solo el perfil." : ""} Asígnala en “Marca y redes” de cada marca.` };
    case "sin_paginas":
      return { tono: "warn", texto: "Se conectó el perfil, pero LinkedIn no dejó leer tus páginas de empresa (hace falta Community Management API en la app)." };
    case "estado":
      return { tono: "bad", texto: "No se pudo verificar la vuelta desde LinkedIn: el enlace venció, se abrió en otra pestaña o no lo inició esta sesión. Vuelve a pulsar “Conectar LinkedIn”." };
    case "permisos":
      return {
        tono: "bad",
        texto: `LinkedIn rechazó los permisos pedidos${q("paginas") ? " para páginas de empresa: tu app no tiene aprobado “Community Management API”" : ": revisa que la app tenga los productos “Sign In with LinkedIn using OpenID Connect” y “Share on LinkedIn”"}.${codigo ? ` (${codigo})` : ""}`,
        soloPerfil: !!q("paginas"),
      };
    case "cancelado":
      return { tono: "warn", texto: "Cancelaste la conexión en LinkedIn. No se conectó nada." };
    case "rechazo":
      return { tono: "bad", texto: `LinkedIn no autorizó la conexión.${codigo ? ` (${codigo})` : ""}` };
    case "credenciales":
      return { tono: "bad", texto: "Falta el Client ID o el Client Secret de LinkedIn. Guárdalos abajo." };
    case "redireccion":
      return { tono: "bad", texto: "LinkedIn dice que la URL de redirección no coincide. Registra en tu app exactamente la que aparece abajo." };
    case "cliente":
      return { tono: "bad", texto: "LinkedIn no aceptó el Client ID o el Client Secret. Revisa que sean los de la app y vuelve a guardarlos." };
    case "token":
      return { tono: "bad", texto: "LinkedIn no entregó el token. Intenta conectar de nuevo; si se repite, revisa las credenciales de la app." };
    default:
      return null;
  }
}

/** "Vence en N días", con aviso y botón para reconectar cuando faltan 7 días o menos (y no se renueva sola). */
function Vencimiento({ c }: { c: Cuenta }) {
  const dias = diasRestantes(c.vence_en);
  if (dias === null) return null;
  const renueva = seRenueva(c.renovable_hasta);
  const reconectar = `/api/linkedin/conectar${c.tipo === "organizacion" ? "?paginas=1" : ""}`;
  if (dias < 0)
    return (
      <span className="flex flex-wrap items-center gap-2">
        <Badge tone="bad">Token vencido</Badge>
        <a href={reconectar} className="btn btn-sm">Reconectar</a>
      </span>
    );
  const texto = dias === 0 ? "Vence hoy" : dias === 1 ? "Vence en 1 día" : `Vence en ${dias} días`;
  if (dias <= AVISO_DIAS && !renueva)
    return (
      <span className="flex flex-wrap items-center gap-2">
        <Badge tone="warn">{texto}</Badge>
        <a href={reconectar} className="btn btn-sm">Reconectar</a>
      </span>
    );
  return <span className="text-xs text-ink-2">{texto}{renueva ? " · se renueva sola" : ""}</span>;
}

type MarcaCuentas = Awaited<ReturnType<typeof marcasYSusCuentas>>[number];

function Fila({ c, marcas }: { c: Cuenta; marcas: MarcaCuentas[] }) {
  const tipo = c.proveedor === "linkedin" ? (c.tipo === "organizacion" ? "Página de empresa" : "Perfil") : null;
  return (
    <li className="flex flex-wrap items-center gap-4 px-4 py-3 text-sm">
      <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
        <Avatar nombre={c.nombre} foto={c.foto} size={32} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{c.nombre}</span>
            <Badge>{c.proveedor === "linkedin" ? "LinkedIn" : "Meta"}</Badge>
            {c.proveedor === "meta" && (c.ig_usuario ? <Badge tone="accent">@{c.ig_usuario}</Badge> : <Badge>Sin Instagram</Badge>)}
            {tipo && <Badge tone="accent">{tipo}</Badge>}
            {c.ultimo_error && <Badge tone="bad">No responde</Badge>}
          </div>
          {c.marcas ? (
            <p className="mt-1 text-xs text-ink-2">La usa: {c.marcas}</p>
          ) : (
            <>
              <p className="mt-1 text-xs text-warn">Ninguna marca la usa: no publica nada hasta que la asignes a una marca y enciendas su publicación automática.</p>
              {marcas.length > 0 ? (
                <UsarEnMarca cuentaId={c.id} marcas={marcas.map((m) => ({ slug: m.slug, nombre: m.nombre, actual: c.proveedor === "linkedin" ? m.linkedin : m.meta }))} />
              ) : (
                <p className="mt-1 text-xs text-ink-2">Todavía no hay marcas.</p>
              )}
            </>
          )}
          {c.ultimo_error && <p className="mt-1 text-xs text-bad">{c.ultimo_error}</p>}
        </div>
      </div>
      {c.proveedor === "linkedin" && <Vencimiento c={c} />}
      {c.creador_nombre && <span className="text-xs"><Persona nombre={c.creador_nombre} foto={c.creador_foto} accion="la conectó" size={18} /></span>}
      <div className="flex gap-2">
        <ActionButton action={probarCuentaDe.bind(null, c.id)} className="btn btn-sm" pendingLabel="Probando…">Probar</ActionButton>
        <ActionButton action={quitarCuentaDe.bind(null, c.id)} className="btn btn-sm btn-quiet" confirm={`¿Quitar la cuenta “${c.nombre}”? Se borran sus tokens.`}>Quitar</ActionButton>
      </div>
    </li>
  );
}

const TONO = { ok: "bg-ok-soft text-ok", bad: "bg-bad-soft text-bad", warn: "bg-warn-soft text-warn" } as const;

async function Contenido({ searchParams }: PageProps<"/cuentas">) {
  await io();
  const [cuentas, li, h, sp, marcas] = await Promise.all([listarCuentas(), estadoCredenciales(), headers(), searchParams, marcasYSusCuentas()]);
  const redireccion = redireccionDe(h);
  const aviso = avisoLinkedIn(sp);
  const listo = !!li.clientId && li.secreto;
  return (
    <>
      <PageTitle>Cuentas</PageTitle>
      {aviso && (
        <div role="status" className={`mb-6 rounded-lg px-4 py-3 text-sm ${TONO[aviso.tono]}`}>
          {aviso.texto}
          {aviso.soloPerfil && (
            <> <a href="/api/linkedin/conectar" className="font-medium underline underline-offset-4">Conectar solo el perfil</a></>
          )}
        </div>
      )}
      <Section title={`Cuentas conectadas (${cuentas.length})`} info={<>{PROVEEDORES.meta} y LinkedIn. Cada marca elige en “Marca y redes” qué cuenta usa de cada red.</>}>
        {cuentas.length === 0 ? (
          <Empty>Todavía no hay cuentas conectadas.</Empty>
        ) : (
          <ul className="card divide-y divide-line">
            {cuentas.map((c) => <Fila key={c.id} c={c} marcas={marcas} />)}
          </ul>
        )}
      </Section>
      <Section title="Conectar LinkedIn" info="Un perfil y, si tu app tiene Community Management API, las páginas de empresa que administras. El token dura 60 días.">
        <div className="card space-y-5 p-5">
          <AppLinkedInForm redireccion={redireccion} clientId={li.clientId} conSecreto={li.secreto} entorno={li.entorno} />
          <div className="border-t border-line pt-4">
            <ConectarLinkedIn listo={listo} />
          </div>
        </div>
      </Section>
      <Section title="Conectar Facebook e Instagram">
        <div className="card p-5">
          <ConectarCuentaForm />
        </div>
      </Section>
    </>
  );
}

export default function Page(props: PageProps<"/cuentas">) {
  return (
    <Suspense fallback={<EsqueletoCuentas />}>
      <Contenido {...props} />
    </Suspense>
  );
}
