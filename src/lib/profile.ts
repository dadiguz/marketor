import { z } from "zod";
import { kvJson, kvSet } from "./kv";

/** Ajustes no secretos. Viven en la base (tabla kv, clave "ajustes"), nunca en el repo. */
export const SettingsSchema = z.object({
  /** Versión de la Graph API de Meta. Meta retira versiones viejas cada cierto tiempo. */
  metaVersion: z.string().regex(/^v\d+\.\d+$/).default("v27.0"),
  modelos: z
    .object({
      alto: z.string().default("claude-opus-5-5"),
      medio: z.string().default("claude-sonnet-5-5"),
      bajo: z.string().default("claude-haiku-5-5"),
    })
    .default({ alto: "claude-opus-5-5", medio: "claude-sonnet-5-5", bajo: "claude-haiku-5-5" }),
});
export type Settings = z.infer<typeof SettingsSchema>;

// Se leen en casi cada llamada a Claude: se guardan en memoria hasta que alguien los cambia.
let cache: { valor: Settings; hasta: number } | null = null;

export async function readSettings(): Promise<Settings> {
  if (cache && cache.hasta > Date.now()) return cache.valor;
  const valor = SettingsSchema.parse((await kvJson<unknown>("ajustes")) ?? {});
  cache = { valor, hasta: Date.now() + 60_000 };
  return valor;
}

export async function writeSettings(s: Settings) {
  await kvSet("ajustes", JSON.stringify(s));
  cache = null;
}
