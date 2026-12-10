import { Suspense } from "react";
import { AppLogo } from "@/components/logo";
import { entrarConGoogle, entrarConToken, entrarDePrueba } from "@/app/actions";

const ERRORES: Record<string, string> = {
  AccessDenied: "Esa cuenta no tiene acceso. Entra con tu correo de la empresa.",
  CredentialsSignin: "El token no es válido.",
};

async function Formulario({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? (ERRORES[sp.error] ?? "No se pudo iniciar sesión. Intenta de nuevo.") : null;
  const volver = typeof sp.volver === "string" && sp.volver.startsWith("/") && !sp.volver.startsWith("//") ? sp.volver : "/";
  const dominio = process.env.ALLOWED_EMAIL_DOMAIN || "";
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center justify-center gap-3 font-serif text-3xl tracking-tight">
          <AppLogo size={32} />
          Marketor
        </div>
        <div className="card space-y-5 p-6">
          <div className="text-center">
            <h1 className="text-lg font-medium">Inicia sesión</h1>
            <p className="mt-1 text-sm text-ink-2">{dominio ? <>Con tu cuenta de Google de @{dominio}.</> : "Falta configurar ALLOWED_EMAIL_DOMAIN en el servidor."}</p>
          </div>
          {error && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p>}
          <form action={entrarConGoogle.bind(null, volver)}>
            <button className="btn w-full justify-center gap-3 py-2.5">
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
                <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
                <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
                <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
              </svg>
              Entrar con Google
            </button>
          </form>
          {process.env.ALLOW_DEV_LOGIN === "true" && process.env.NODE_ENV !== "production" && (
            <form action={entrarDePrueba.bind(null, volver)}>
              <button className="btn btn-quiet w-full justify-center">Entrar en modo de prueba</button>
            </form>
          )}
        </div>
        {process.env.BOT_TOKEN && (
          <details className="mt-6 text-center text-xs text-ink-3">
            <summary className="cursor-pointer hover:text-ink-2">Acceso con token</summary>
            <form action={entrarConToken.bind(null, volver)} className="mt-3 flex gap-2">
              <label className="sr-only" htmlFor="token">Token</label>
              <input id="token" name="token" type="password" required className="input min-w-0 flex-1" autoComplete="off" />
              <button className="btn">Entrar</button>
            </form>
          </details>
        )}
      </div>
    </main>
  );
}

export default function Login(props: PageProps<"/login">) {
  return (
    <Suspense fallback={<main className="min-h-screen" />}>
      <Formulario {...props} />
    </Suspense>
  );
}
