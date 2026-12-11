import { NextResponse, type NextRequest } from "next/server";
import { run } from "@/lib/db";
import { quienSiHay } from "@/lib/sesion";
import { canjearCodigo, COOKIE_OAUTH, crearCuentasLinkedIn, leerEstado, origenApp, paginasAdmin, perfilDe, type PaginaLinkedIn } from "@/lib/linkedin";

/**
 * Vuelta de LinkedIn: comprueba el state contra la cookie, cambia el code por el token, lee el perfil y, si se pidieron,
 * las páginas de empresa que administra la persona. Crea una cuenta por perfil y por página y vuelve a Cuentas con un aviso.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const origen = origenApp(req.headers);
  const ir = (q: Record<string, string>) => {
    const u = new URL("/cuentas", origen);
    for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
    const r = NextResponse.redirect(u);
    r.cookies.set(COOKIE_OAUTH, "", { httpOnly: true, sameSite: "lax", maxAge: 0, path: "/api/linkedin" });
    r.headers.set("Cache-Control", "no-store");
    return r;
  };

  const yo = await quienSiHay();
  if (!yo) return Response.json({ error: "Inicia sesión." }, { status: 401 });
  const e = leerEstado(req.cookies.get(COOKIE_OAUTH)?.value, sp.get("state"));
  if (!e || e.uid !== yo.id) return ir({ linkedin: "estado" });

  const error = sp.get("error");
  if (error) {
    const codigo = error.replace(/[^a-z_]/gi, "").slice(0, 40);
    const tipo = /scope/i.test(error) ? "permisos" : /cancel/i.test(error) ? "cancelado" : "rechazo";
    return ir({ linkedin: tipo, codigo, ...(e.paginas ? { paginas: "1" } : {}) });
  }
  const code = sp.get("code");
  if (!code) return ir({ linkedin: "estado" });

  try {
    const t = await canjearCodigo(code, e.redirectUri);
    const perfil = await perfilDe(t.accessToken);
    let paginas: PaginaLinkedIn[] = [];
    let sinPaginas = false;
    if (e.paginas) {
      try {
        paginas = await paginasAdmin(t.accessToken);
      } catch {
        sinPaginas = true;
      }
    }
    const ids = await crearCuentasLinkedIn(t, perfil, paginas, yo.id);
    await run(
      "INSERT INTO audit_log (quien, que, detalle, usuario_id) VALUES (?, ?, ?, ?)",
      yo.nombre, "cuenta_conectada", `LinkedIn: ${[perfil.nombre, ...paginas.map((p) => p.nombre)].join(", ")}`, yo.id,
    );
    return ir({ linkedin: sinPaginas ? "sin_paginas" : "ok", n: String(ids.length), ...(e.paginas && !sinPaginas && !paginas.length ? { ninguna: "1" } : {}) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("LinkedIn callback:", msg);
    return ir({ linkedin: /redirect_uri/i.test(msg) ? "redireccion" : /client/i.test(msg) ? "cliente" : "token" });
  }
}
