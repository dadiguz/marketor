import { NextResponse, type NextRequest } from "next/server";
import { quienSiHay } from "@/lib/sesion";
import { COOKIE_OAUTH, credenciales, firmarEstado, origenApp, redireccionDe, urlAutorizacion } from "@/lib/linkedin";

/**
 * "Conectar LinkedIn": guarda en una cookie firmada un state aleatorio (contra CSRF) y manda a LinkedIn a autorizar.
 * ?paginas=1 pide también los permisos de páginas de empresa (Community Management API).
 */
export async function GET(req: NextRequest) {
  const yo = await quienSiHay();
  if (!yo) return Response.json({ error: "Inicia sesión." }, { status: 401 });
  const origen = origenApp(req.headers);
  const c = await credenciales();
  if (!c) return NextResponse.redirect(new URL("/cuentas?linkedin=credenciales", origen));
  const redirectUri = redireccionDe(req.headers);
  const paginas = req.nextUrl.searchParams.get("paginas") === "1";
  const { valor, state } = firmarEstado({ redirectUri, paginas, uid: yo.id });
  const res = NextResponse.redirect(urlAutorizacion({ clientId: c.clientId, redirectUri, state, paginas }));
  res.cookies.set(COOKIE_OAUTH, valor, { httpOnly: true, sameSite: "lax", secure: redirectUri.startsWith("https:"), maxAge: 600, path: "/api/linkedin" });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
