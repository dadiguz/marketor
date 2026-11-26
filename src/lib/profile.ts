import fs from "node:fs";
import { z } from "zod";
import { settingsPath } from "./paths";

/** Ajustes no secretos. Viven en ~/.marketor/ajustes.json, nunca en el repo. */
export const SettingsSchema = z.object({
  /** Quién opera esta instalación; queda en el registro de cada post. */
  operador: z.string().trim().max(60).default(""),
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

export function readSettings(): Settings {
  try {
    return SettingsSchema.parse(JSON.parse(fs.readFileSync(settingsPath(), "utf8")));
  } catch {
    return SettingsSchema.parse({});
  }
}

export function writeSettings(s: Settings) {
  fs.writeFileSync(settingsPath(), JSON.stringify(s, null, 2) + "\n", { mode: 0o600 });
}

export const operador = () => readSettings().operador || "Operador";
