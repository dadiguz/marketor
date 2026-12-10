import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { getSecret } from "../secrets";
import { readSettings } from "../profile";
import { run } from "../db";
import { usuarioEnCurso } from "../quien";

/** Claude con la API key del usuario. Los niveles son abstractos; Ajustes los mapea a modelos concretos. */
export type Tier = "alto" | "medio" | "bajo";

export class NoApiKeyError extends Error {
  constructor() {
    super("Falta la API key de Claude. Agrégala en Ajustes.");
  }
}

/** USD por millón de tokens [entrada, salida]. Referencia, no factura: confirma en la página de precios. */
const PRICES: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
};

export const modelFor = async (tier: Tier): Promise<string> => (await readSettings()).modelos[tier];

async function client(): Promise<Anthropic> {
  const apiKey = await getSecret("anthropic_api_key");
  if (!apiKey) throw new NoApiKeyError();
  return new Anthropic({ apiKey, maxRetries: 2 });
}

/** Llamada mínima para validar la llave: listar un modelo no consume tokens. */
export async function validateApiKey(apiKey: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await new Anthropic({ apiKey, maxRetries: 0 }).models.list({ limit: 1 });
    return { ok: true };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return { ok: false, error: "La llave no es válida." };
    if (e instanceof Anthropic.PermissionDeniedError) return { ok: false, error: "La llave no tiene permisos." };
    if (e instanceof Anthropic.APIConnectionError) return { ok: false, error: "No hay conexión con la API." };
    if (e instanceof Anthropic.APIError) return { ok: false, error: `Error ${e.status}: ${e.message}` };
    return { ok: false, error: String(e) };
  }
}

/** Mensaje de error en palabras del usuario. */
export function errorLegible(e: unknown): string {
  if (e instanceof NoApiKeyError) return e.message;
  if (e instanceof Anthropic.AuthenticationError) return "La API key de Claude ya no es válida. Revísala en Ajustes.";
  if (e instanceof Anthropic.RateLimitError) return "Límite de uso de la API de Claude. Intenta de nuevo en unos minutos.";
  if (e instanceof Anthropic.APIConnectionError) return "No hay conexión con la API de Claude.";
  if (e instanceof Anthropic.APIError) return `Claude respondió con error ${e.status}.`;
  return e instanceof Error ? e.message : String(e);
}

export type Imagen = { tipo: "image/jpeg" | "image/png" | "image/webp" | "image/gif"; base64: string };

/** USD por búsqueda web de Claude. Referencia, no factura. */
const USD_POR_BUSQUEDA = 0.01;

export type Hallazgo = { url: string; titulo: string; fecha: string | null };

/**
 * Claude busca en la web y devuelve lo que encontró en texto, más las páginas que consultó.
 * La búsqueda corre en los servidores de Anthropic con la llave del usuario.
 */
export async function buscarEnWeb(opts: { tier: Tier; system: string; prompt: string; paso: string; maxBusquedas?: number }): Promise<{ texto: string; paginas: Hallazgo[]; busquedas: number }> {
  const c = await client();
  const model = await modelFor(opts.tier);
  const t0 = Date.now();
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: opts.prompt }];
  const paginas = new Map<string, Hallazgo>();
  let texto = "";
  let [entrada, salida, busquedas] = [0, 0, 0];
  // "pause_turn": la búsqueda sigue en el servidor; se reenvía lo recibido para que continúe.
  for (let vuelta = 0; vuelta < 4; vuelta++) {
    const res = await c.messages.create({
      model,
      max_tokens: 8000,
      system: opts.system,
      output_config: { effort: "low" },
      tools: [{ type: "web_search_20260209", name: "web_search", max_uses: opts.maxBusquedas ?? 5 }],
      messages,
    });
    entrada += res.usage.input_tokens;
    salida += res.usage.output_tokens;
    busquedas += res.usage.server_tool_use?.web_search_requests ?? 0;
    for (const b of res.content) {
      if (b.type === "text") texto += b.text;
      // Si la búsqueda falla, el contenido es un objeto de error y no una lista.
      else if (b.type === "web_search_tool_result" && Array.isArray(b.content)) for (const r of b.content) if (!paginas.has(r.url)) paginas.set(r.url, { url: r.url, titulo: r.title, fecha: r.page_age });
    }
    if (res.stop_reason === "refusal") throw new Error("Claude no quiso completar esto.");
    if (res.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: res.content });
  }
  const [pin, pout] = PRICES[model] ?? [0, 0];
  await run(
    "INSERT INTO usage_log (paso, modelo, tokens_entrada, tokens_salida, costo_usd, duracion_ms, usuario_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
    opts.paso, model, entrada, salida, (entrada * pin + salida * pout) / 1e6 + busquedas * USD_POR_BUSQUEDA, Date.now() - t0, usuarioEnCurso(),
  );
  return { texto, paginas: [...paginas.values()], busquedas };
}

/** Salida estructurada validada por Zod. Acepta imágenes (para leer screenshots). */
export async function extract<S extends z.ZodType>(opts: {
  tier: Tier;
  system: string;
  prompt: string;
  schema: S;
  paso: string;
  imagenes?: Imagen[];
  maxTokens?: number;
}): Promise<z.infer<S>> {
  const c = await client();
  const model = await modelFor(opts.tier);
  const t0 = Date.now();
  const content: Anthropic.ContentBlockParam[] = [
    ...(opts.imagenes ?? []).map((i): Anthropic.ContentBlockParam => ({ type: "image", source: { type: "base64", media_type: i.tipo, data: i.base64 } })),
    { type: "text", text: opts.prompt },
  ];
  const res = await c.messages.parse({
    model,
    max_tokens: opts.maxTokens ?? 16000,
    system: opts.system,
    output_config: { effort: "low", format: zodOutputFormat(opts.schema) },
    messages: [{ role: "user", content }],
  });
  const [pin, pout] = PRICES[model] ?? [0, 0];
  await run(
    "INSERT INTO usage_log (paso, modelo, tokens_entrada, tokens_salida, costo_usd, duracion_ms, usuario_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
    opts.paso,
    model,
    res.usage.input_tokens,
    res.usage.output_tokens,
    (res.usage.input_tokens * pin + res.usage.output_tokens * pout) / 1e6,
    Date.now() - t0,
    usuarioEnCurso(),
  );
  if (res.stop_reason === "refusal") throw new Error("Claude no quiso completar esto.");
  if (res.parsed_output == null) throw new Error("La respuesta de Claude no cumplió el formato esperado.");
  return res.parsed_output as z.infer<S>;
}
