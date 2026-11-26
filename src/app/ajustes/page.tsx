import { Suspense } from "react";
import { io } from "next/cache";
import { readSettings } from "@/lib/profile";
import { getSecret, mask } from "@/lib/secrets";
import { dataDir } from "@/lib/paths";
import { all } from "@/lib/db";
import { PageTitle, Section, Badge, Fold } from "@/components/ui";
import { ApiKeyForm, BlobForm, DatosButtons, OperadorForm } from "./forms";

async function AjustesContent() {
  await io();
  const settings = readSettings();
  const key = await getSecret("anthropic_api_key");
  const blob = Boolean(await getSecret("vercel_blob"));
  const uso = all<{ modelo: string; llamadas: number; costo: number }>(
    "SELECT modelo, COUNT(*) llamadas, SUM(costo_usd) costo FROM usage_log WHERE fecha >= date('now','-30 day') GROUP BY modelo ORDER BY costo DESC",
  );

  return (
    <div className="max-w-2xl">
      <PageTitle>Ajustes</PageTitle>

      <Section title="API key de Claude" aside={key ? <Badge tone="ok">Conectada</Badge> : <Badge tone="warn">Sin conectar</Badge>}>
        <p className="mb-3 text-sm text-ink-2">Claude redacta los posts y lee las referencias. La llave se guarda en el llavero de este equipo, nunca en el repositorio.</p>
        {key && <p className="mb-3 font-mono text-sm text-ink-2">{mask(key)}</p>}
        <ApiKeyForm hasKey={Boolean(key)} />
      </Section>

      <Section title="Quién opera">
        <p className="mb-3 text-sm text-ink-2">Este nombre queda en cada post que se crea o se aprueba desde este equipo.</p>
        <OperadorForm operador={settings.operador} />
      </Section>

      <Section title="Almacenamiento para Instagram" aside={blob ? <Badge tone="ok">Conectado</Badge> : <Badge>Sin conectar</Badge>}>
        <p className="mb-3 text-sm text-ink-2">
          Instagram no recibe el archivo de la imagen: la descarga de una dirección pública. Marketor sube la imagen a Vercel Blob justo antes de publicar y la borra al terminar. En Vercel crea un almacén Blob de acceso público y copia su token de lectura y escritura. Facebook no lo necesita.
        </p>
        <BlobForm hasToken={blob} />
      </Section>

      <Section title="Redes">
        <p className="text-sm text-ink-2">
          Facebook e Instagram se conectan por marca, en “Marca y redes”. LinkedIn y X todavía no publican solos: sus posts se descargan como paquete y se publican a mano.
        </p>
      </Section>

      <Fold title="Consumo de Claude de los últimos 30 días">
        {uso.length === 0 ? (
          <p className="text-sm text-ink-2">Sin consumo registrado.</p>
        ) : (
          <table className="w-full text-sm">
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
        <p className="mt-2 text-xs text-ink-3">Modelos: redacción {settings.modelos.alto} · lectura de referencias {settings.modelos.medio}</p>
      </Fold>

      <Section title="Mis datos" aside={<DatosButtons />}>
        <p className="text-sm text-ink-2">
          Todo vive fuera del repositorio, en <code className="font-mono text-xs">{dataDir()}</code>. “Exportar todo” baja un .zip con la base, las marcas y las imágenes de los posts (sin la llave de Claude) para llevarlo a otra máquina.
        </p>
      </Section>
    </div>
  );
}

export default function Ajustes() {
  return (
    <Suspense fallback={<p className="text-sm text-ink-3">Cargando…</p>}>
      <AjustesContent />
    </Suspense>
  );
}
