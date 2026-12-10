import crypto from "node:crypto";
import type { NextAuthConfig } from "next-auth";
import type { Provider } from "next-auth/providers";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";

/**
 * Sesión con Google, solo para correos del dominio autorizado (ALLOWED_EMAIL_DOMAIN).
 * Configuración compartida y sin base de datos, para que también la use el proxy.
 */
// Sin ALLOWED_EMAIL_DOMAIN nadie entra con Google: el dominio nunca va escrito en el código.
export const DOMINIO = (process.env.ALLOWED_EMAIL_DOMAIN || "").trim().toLowerCase();

const iguales = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

const providers: Provider[] = [
  Google({ authorization: { params: { hd: DOMINIO, prompt: "select_account" } } }),
];

// El bot que opera la interfaz no puede pasar por Google: entra con un token (BOT_TOKEN).
if (process.env.BOT_TOKEN) {
  providers.push(
    Credentials({
      id: "bot",
      name: "Token",
      credentials: { token: { label: "Token", type: "password" } },
      authorize: async (c) => {
        const t = typeof c?.token === "string" ? c.token : "";
        return t && iguales(t, process.env.BOT_TOKEN!) ? { id: "bot", name: "Bot", email: `bot@${DOMINIO || "local"}` } : null;
      },
    }),
  );
}

// Acceso de prueba SOLO para desarrollo (ALLOW_DEV_LOGIN=true). Nunca en producción.
if (process.env.ALLOW_DEV_LOGIN === "true" && process.env.NODE_ENV !== "production") {
  providers.push(
    Credentials({
      id: "dev",
      name: "Modo de prueba",
      credentials: {},
      authorize: async () => ({ id: "dev", name: "Usuario de prueba", email: `prueba@${DOMINIO || "local"}` }),
    }),
  );
}

export default {
  pages: { signIn: "/login", error: "/login" },
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  trustHost: true,
  providers,
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider !== "google") return true;
      // El parámetro hd solo sugiere la cuenta: se comprueba el dominio y que el correo esté verificado.
      const email = (profile?.email ?? "").toLowerCase();
      return DOMINIO !== "" && profile?.email_verified === true && email.endsWith(`@${DOMINIO}`) && (profile?.hd ?? "").toString().toLowerCase() === DOMINIO;
    },
  },
} satisfies NextAuthConfig;
