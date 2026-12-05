import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  experimental: {
    // Paquetes de marca y respaldos completos pasan por el proxy de sesión: Next guarda el cuerpo en
    // memoria hasta este tope (10 MB por defecto) y truncaría las subidas grandes.
    proxyClientMaxBodySize: "300mb",
  },
  // Para ver la app en desarrollo a través de un túnel: los dominios permitidos se ponen en
  // MARKETOR_DEV_ORIGINS (en .env.local, separados por comas). Sin eso, solo responde en esta máquina.
  allowedDevOrigins: (process.env.MARKETOR_DEV_ORIGINS ?? "").split(",").map((x) => x.trim()).filter(Boolean),
  partialPrefetching: true,
  // Llavero del sistema: módulo nativo, se carga con require de Node.
  serverExternalPackages: ["@napi-rs/keyring"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
