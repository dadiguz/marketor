import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import authConfig from "@/auth.config";

// Sin sesión no se ve nada: las páginas mandan a /login y las rutas de /api responden 401.
// Las acciones y rutas vuelven a comprobar la sesión por su cuenta (quien()).
const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const libre = pathname === "/login" || pathname.startsWith("/api/auth") || pathname.startsWith("/publico/");
  if (!req.auth && !libre) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Inicia sesión." }, { status: 401 });
    const url = new URL("/login", req.nextUrl.origin);
    if (pathname !== "/") url.searchParams.set("volver", pathname + req.nextUrl.search);
    return NextResponse.redirect(url);
  }
  if (req.auth && pathname === "/login") return NextResponse.redirect(new URL("/", req.nextUrl.origin));
  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|woff2?)$).*)"],
};
