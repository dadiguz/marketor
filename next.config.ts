import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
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
