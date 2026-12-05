import { get, run } from "./db";

/** Valores sueltos guardados en la base (tabla kv): ajustes y secretos cifrados. */
export async function kvGet(key: string): Promise<string | null> {
  return (await get<{ value: string }>("SELECT value FROM kv WHERE key = ?", key))?.value ?? null;
}

export async function kvSet(key: string, value: string) {
  await run(
    "INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, actualizado_en = datetime('now')",
    key, value,
  );
}

export async function kvJson<T>(key: string): Promise<T | null> {
  const v = await kvGet(key);
  if (v == null) return null;
  try {
    return JSON.parse(v) as T;
  } catch {
    return null;
  }
}
