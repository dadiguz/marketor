"use client";

import { removePexelsKey, savePexelsKey, removeApiKey, removeBlobToken, removeSourceToken, saveApiKey, saveBlobToken, saveSettings, saveSourceToken } from "@/app/actions";
import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/toaster";
import { ActionButton, FormMessage, StatefulForm } from "@/components/client";

export function ApiKeyForm({ hasKey }: { hasKey: boolean }) {
  return (
    <div className="space-y-3">
      <StatefulForm action={saveApiKey} className="flex flex-wrap items-start gap-2">
        {(state, pending) => (
          <>
            <label className="sr-only" htmlFor="apiKey">API key de Claude</label>
            <input id="apiKey" name="apiKey" type="password" autoComplete="off" className="input min-w-0 flex-1 font-mono" placeholder={hasKey ? "Pega una llave nueva para reemplazarla" : "sk-ant-…"} />
            <button className="btn btn-primary" disabled={pending}>{pending ? "Probando…" : hasKey ? "Reemplazar" : "Conectar"}</button>
            <div className="w-full"><FormMessage state={state} /></div>
          </>
        )}
      </StatefulForm>
      {hasKey && (
        <ActionButton action={removeApiKey} className="btn btn-quiet" confirm="¿Borrar la API key de este equipo?">
          Borrar llave
        </ActionButton>
      )}
    </div>
  );
}

export function OperadorForm({ operador }: { operador: string }) {
  return (
    <StatefulForm action={saveSettings} className="flex flex-wrap items-start gap-2">
      {(state, pending) => (
        <>
          <label className="sr-only" htmlFor="operador">Nombre de quien opera</label>
          <input id="operador" name="operador" className="input min-w-0 flex-1" placeholder="Tu nombre, o el del bot que opera" defaultValue={operador} maxLength={60} />
          <button className="btn" disabled={pending}>{pending ? "Guardando…" : "Guardar"}</button>
          <div className="w-full"><FormMessage state={state} /></div>
        </>
      )}
    </StatefulForm>
  );
}

export function DatosButtons() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  return (
    <span className="flex gap-2">
      <input
        ref={input}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          if (!window.confirm(`¿Reemplazar todos tus datos con “${f.name}”? Lo actual se guarda antes en respaldos.`)) return;
          start(async () => {
            const fd = new FormData();
            fd.append("archivo", f);
            const r = await fetch("/api/importar", { method: "POST", body: fd })
              .then((x) => x.json())
              .catch(() => ({ error: "No se pudo subir el archivo." }));
            if (r.error) toast(r.error, "error");
            else {
              toast(`Importado: ${r.marcas} marca(s) y ${r.posts} post(s).`);
              router.refresh();
            }
          });
        }}
      />
      <button type="button" className="btn btn-quiet" disabled={pending} onClick={() => input.current?.click()}>
        {pending ? "Importando…" : "Importar todo"}
      </button>
      <a href="/api/exportar" download className="btn">Exportar todo</a>
    </span>
  );
}

export function BlobForm({ hasToken }: { hasToken: boolean }) {
  return (
    <div className="space-y-3">
      <StatefulForm action={saveBlobToken} className="flex flex-wrap items-start gap-2">
        {(state, pending) => (
          <>
            <label className="sr-only" htmlFor="blobToken">Token de Vercel Blob</label>
            <input id="blobToken" name="blobToken" type="password" autoComplete="off" className="input min-w-0 flex-1 font-mono" placeholder={hasToken ? "Pega un token nuevo para reemplazarlo" : "Token de lectura y escritura (BLOB_READ_WRITE_TOKEN)"} />
            <button className="btn" disabled={pending}>{pending ? "Probando…" : hasToken ? "Reemplazar" : "Conectar"}</button>
            <div className="w-full"><FormMessage state={state} /></div>
          </>
        )}
      </StatefulForm>
      {hasToken && (
        <ActionButton action={removeBlobToken} className="btn btn-quiet" confirm="¿Borrar el token de Vercel Blob de este equipo?">
          Borrar token
        </ActionButton>
      )}
    </div>
  );
}

export function SourceTokenForm({ cual, hasToken, label }: { cual: "dailydev_token" | "x_bearer"; hasToken: boolean; label: string }) {
  return (
    <div className="space-y-3">
      <StatefulForm action={saveSourceToken.bind(null, cual)} className="flex flex-wrap items-start gap-2">
        {(state, pending) => (
          <>
            <label className="sr-only" htmlFor={cual}>{label}</label>
            <input id={cual} name="token" type="password" autoComplete="off" className="input min-w-0 flex-1 font-mono" placeholder={hasToken ? "Pega un token nuevo para reemplazarlo" : label} />
            <button className="btn" disabled={pending}>{pending ? "Guardando…" : hasToken ? "Reemplazar" : "Guardar"}</button>
            <div className="w-full"><FormMessage state={state} /></div>
          </>
        )}
      </StatefulForm>
      {hasToken && (
        <ActionButton action={removeSourceToken.bind(null, cual)} className="btn btn-quiet" confirm="¿Borrar este token de este equipo?">
          Borrar token
        </ActionButton>
      )}
    </div>
  );
}

export function PexelsForm({ hasKey }: { hasKey: boolean }) {
  return (
    <div className="space-y-3">
      <StatefulForm action={savePexelsKey} className="flex flex-wrap items-start gap-2">
        {(state, pending) => (
          <>
            <label className="sr-only" htmlFor="pexels">Llave de la API de Pexels</label>
            <input id="pexels" name="token" type="password" autoComplete="off" className="input min-w-0 flex-1 font-mono" placeholder={hasKey ? "Pega una llave nueva para reemplazarla" : "Llave de la API de Pexels"} />
            <button className="btn" disabled={pending}>{pending ? "Probando…" : hasKey ? "Reemplazar" : "Conectar"}</button>
            <div className="w-full"><FormMessage state={state} /></div>
          </>
        )}
      </StatefulForm>
      {hasKey && (
        <ActionButton action={removePexelsKey} className="btn btn-quiet" confirm="¿Borrar la llave de Pexels de este equipo?">
          Borrar llave
        </ActionButton>
      )}
    </div>
  );
}
