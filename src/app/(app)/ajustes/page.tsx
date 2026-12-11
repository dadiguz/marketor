import { EsqueletoAjustes } from "@/components/skeleton";
import { Suspense } from "react";
import { io } from "next/cache";
import { readSettings } from "@/lib/profile";
import { dondeSecreto, getSecret, mask } from "@/lib/secrets";
import { all } from "@/lib/db";
import { dominioPublico } from "@/lib/almacen";
import { PageTitle, Section, Badge, Fold } from "@/components/ui";
import { Info } from "@/components/info";
import { Avatar } from "@/components/persona";
import { PexelsForm, ApiKeyForm, BlobForm, DatosButtons, SourceTokenForm } from "./forms";
import { Agentes } from "./agentes";
import { listarLlaves } from "@/lib/llaves";

const ACCION: Record<string, string> = {
  post_aprobado: "aprobó un post", post_publicado: "publicó un post", post_borrador: "regresó un post a borrador", post_editado: "editó un post",
  posts_generados: "generó posts", posts_propuestos: "pidió posts", semana_propuesta: "pidió una semana", semana_aceptada: "aceptó una semana",
  semana_descartada: "descartó una semana", topics_propuestos: "pidió topics", marca_creada: "creó una marca", marca_importada: "importó una marca",
  marca_guardada: "editó una marca", cuenta_conectada: "conectó una cuenta", cuenta_asignada: "cambió la cuenta de una marca",
  propuesta_aplicada: "aplicó un cambio", lamina_corregida: "corrigió una lámina", posts_eliminados: "eliminó posts", post_eliminado: "eliminó un post",
  llave_creada: "creó una llave de agente", llave_revocada: "revocó una llave de agente",
  marca_asignada: "cambió el responsable de una marca", post_asignado: "asignó un post", posts_asignados: "asignó posts", ad_asignado: "asignó un anuncio",
  semana_asignada: "asignó una semana",
};

async function AjustesContent() {
  await io();
  const [settings, key, blob, pexels, dailydev, xBearer, uso, actividad, llaves, porPersona] = await Promise.all([
    readSettings(),
    getSecret("anthropic_api_key"),
    getSecret("vercel_blob").then(Boolean),
    getSecret("pexels_key").then(Boolean),
    getSecret("dailydev_token").then(Boolean),
    getSecret("x_bearer").then(Boolean),
    all<{ modelo: string; llamadas: number; costo: number }>("SELECT modelo, COUNT(*) llamadas, SUM(costo_usd) costo FROM usage_log WHERE fecha >= date('now','-30 day') GROUP BY modelo ORDER BY costo DESC"),
    all<{ id: number; quien: string; que: string; detalle: string; fecha: string; foto: string | null; tipo: string | null }>(
      "SELECT a.id, COALESCE(u.nombre, a.quien) AS quien, a.que, a.detalle, datetime(a.fecha, 'localtime') AS fecha, u.foto, u.tipo FROM audit_log a LEFT JOIN usuarios u ON u.id = a.usuario_id ORDER BY a.id DESC LIMIT 15",
    ),
    listarLlaves(),
    all<{ id: number | null; nombre: string | null; foto: string | null; tipo: string | null; llamadas: number; costo: number }>(
      `SELECT u.id, u.nombre, u.foto, u.tipo, COUNT(*) llamadas, SUM(l.costo_usd) costo
       FROM usage_log l LEFT JOIN usuarios u ON u.id = l.usuario_id
       WHERE l.fecha >= date('now','-30 day') GROUP BY u.id, u.nombre, u.foto, u.tipo ORDER BY costo DESC`,
    ),
  ]);
  const aLocal = (f: string | null) => (f ? f.slice(0, 16) : null);
  const enEntorno = dondeSecreto("anthropic_api_key") === "entorno";

  return (
    <div className="max-w-2xl">
      <PageTitle>Ajustes</PageTitle>

      <Section
        title="API key de Claude"
        tutorial="api-key"
        info="Lo único obligatorio. Se guarda cifrada en la base, o se toma de la variable ANTHROPIC_API_KEY del servidor."
        aside={key ? <Badge tone="ok">{enEntorno ? "Del servidor" : "Conectada"}</Badge> : <Badge tone="warn">Sin conectar</Badge>}
      >
        {key && <p className="mb-3 font-mono text-sm text-ink-2">{mask(key)}</p>}
        {!enEntorno && <ApiKeyForm hasKey={Boolean(key)} />}
      </Section>

      <Section title="Mis datos" info="“Exportar todo” baja un .zip con los datos, las marcas y las imágenes (nunca llaves ni tokens). “Importar todo” lo restaura; también acepta el .zip de la versión de escritorio." aside={<DatosButtons />}>
        <span />
      </Section>

      <Section
        title="Agentes"
        id="agentes"
        tutorial="agentes"
        info="Cada agente usa la API (/api/v1) con su propia llave. Lo que hace queda a su nombre. Conectar cuentas de Meta o LinkedIn, las llaves de servicios y exportar o importar todo siguen siendo solo de esta pantalla."
        aside={<a href="/api/v1/openapi.json" target="_blank" rel="noreferrer" className="text-xs text-ink-2 underline underline-offset-4 hover:text-ink">Descripción de la API</a>}
      >
        <Agentes
          llaves={llaves.map((k) => ({
            id: k.id,
            prefijo: k.prefijo,
            permisos: k.permisos,
            creada: aLocal(k.creado_en) ?? "",
            ultimoUso: aLocal(k.ultimo_uso),
            revocada: !!k.revocada_en,
            agente: k.agente.nombre,
            creador: k.creado_por,
          }))}
        />
      </Section>

      <h2 className="mb-1 mt-10 text-sm font-medium uppercase tracking-wider text-ink-2">Conexiones opcionales</h2>
      <Fold title={<>Banco de fotos · {pexels ? "Pexels conectado" : "Openverse, sin llave"}</>}>
        <p className="mb-3 flex items-center gap-1.5 text-sm text-ink-2">
          Llave gratuita de <a href="https://www.pexels.com/api/" target="_blank" rel="noreferrer noopener" className="text-accent underline underline-offset-4">pexels.com/api</a>
          <Info>Sin llave se buscan fotos de dominio público (CC0) en Openverse, que no piden atribución. Con llave de Pexels se busca primero ahí: más variedad y fotos verticales.</Info>
        </p>
        <PexelsForm hasKey={pexels} />
      </Fold>

      <Fold title={<>Almacenamiento para publicar en Instagram · {blob ? "Vercel Blob" : dominioPublico() ? "tu dominio" : "sin conectar"}</>}>
        <p className="mb-3 flex items-center gap-1.5 text-sm text-ink-2">
          Token de lectura y escritura de un almacén Vercel Blob público
          <Info>Instagram no recibe el archivo: lo descarga de una dirección pública. En el servidor con https no hace falta: las imágenes se sirven un momento desde tu dominio. Vercel Blob es la opción para la versión de escritorio. Facebook no lo necesita.</Info>
        </p>
        <BlobForm hasToken={blob} />
      </Fold>

      <Fold title={<>daily.dev como fuente de topics · {dailydev ? "conectado" : "sin conectar"}</>}>
        <p className="mb-3 flex items-center gap-1.5 text-sm text-ink-2">
          Token personal de daily.dev (Ajustes → API)
          <Info>Las cuentas gratis tienen 200 solicitudes cada 30 días; cada lectura de una fuente gasta una. Sin token también sirve el RSS de tus marcadores.</Info>
        </p>
        <SourceTokenForm cual="dailydev_token" hasToken={dailydev} label="Token personal de daily.dev" />
      </Fold>

      <Fold title={<>X como fuente de topics · {xBearer ? "conectado" : "sin conectar"}</>}>
        <p className="mb-3 flex items-center gap-1.5 text-sm text-ink-2">
          Bearer Token de tu app de X
          <Info>De paga: X cobra por cada post leído. Marketor solo lee X cuando pulsas “Leer” en una fuente, y antes te muestra el costo estimado.</Info>
        </p>
        <SourceTokenForm cual="x_bearer" hasToken={xBearer} label="Bearer Token de la app de X" />
      </Fold>

      <Fold title="Actividad reciente">
        {actividad.length === 0 ? (
          <p className="text-sm text-ink-2">Sin actividad todavía.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {actividad.map((a) => (
              <li key={a.id} className="flex items-center gap-2">
                <Avatar nombre={a.quien} foto={a.foto} tipo={a.tipo ?? undefined} size={20} />
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{a.quien}</span> <span className="text-ink-2">{ACCION[a.que] ?? a.que.replace(/_/g, " ")}</span>
                </span>
                <span className="shrink-0 text-xs text-ink-3">{a.fecha.slice(0, 16)}</span>
              </li>
            ))}
          </ul>
        )}
      </Fold>

      <Fold title="Consumo de Claude de los últimos 30 días">
        {uso.length === 0 ? (
          <p className="text-sm text-ink-2">Sin consumo registrado.</p>
        ) : (
          <table className="w-full text-sm" data-tutorial="consumo-por-modelo">
            <tbody>
              {uso.map((u) => (
                <tr key={u.modelo} className="border-b border-line">
                  <td className="py-2">{u.modelo}</td>
                  <td className="py-2 text-ink-2">{u.llamadas} llamadas</td>
                  <td className="py-2 text-right">US${u.costo.toFixed(2)} (estimado)</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {porPersona.length > 0 && (
          <div className="mt-6" data-tutorial="consumo-por-persona">
            <h3 className="mb-1 text-xs font-medium uppercase tracking-wider text-ink-2">Por persona o agente</h3>
            <table className="w-full text-sm">
              <tbody>
                {porPersona.map((u) => (
                  <tr key={u.id ?? "nadie"} className="border-b border-line">
                    <td className="py-2">
                      {u.id ? (
                        <span className="inline-flex items-center gap-2">
                          <Avatar nombre={u.nombre ?? ""} foto={u.foto} tipo={u.tipo ?? undefined} size={20} />
                          {u.nombre}
                          {u.tipo === "bot" && <span className="text-xs text-ink-3">agente</span>}
                        </span>
                      ) : (
                        <span className="text-ink-2" title="El agendador, o consumo de antes de que se registrara quién lo pidió">Sin registrar</span>
                      )}
                    </td>
                    <td className="py-2 text-ink-2">{u.llamadas} llamadas</td>
                    <td className="py-2 text-right">US${u.costo.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-ink-3">Modelos: redacción {settings.modelos.alto} · revisión {settings.modelos.medio}</p>
      </Fold>
    </div>
  );
}

export default function Ajustes() {
  return (
    <Suspense fallback={<EsqueletoAjustes />}>
      <AjustesContent />
    </Suspense>
  );
}
