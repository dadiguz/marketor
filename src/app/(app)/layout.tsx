import { Suspense } from "react";
import { Sidebar } from "@/components/sidebar";
import { Tareas } from "@/components/tareas";
import { Tutorial } from "@/components/tutorial/tutorial";
import { sidebarBrands } from "@/lib/queries";
import { quienSiHay } from "@/lib/sesion";
import { salir } from "@/app/actions";

async function SidebarData() {
  const [brands, yo] = await Promise.all([sidebarBrands(), quienSiHay()]);
  return (
    <>
      <Sidebar brands={brands} usuario={yo ? { nombre: yo.nombre, email: yo.email, foto: yo.foto, tipo: yo.tipo } : null} salir={salir} />
      {/* Tutorial guiado: solo para personas (los agentes usan la API). */}
      <Tutorial brands={brands.map((b) => ({ slug: b.slug, nombre: b.nombre }))} persona={yo?.tipo === "persona"} />
    </>
  );
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <Suspense fallback={<aside className="fixed inset-y-0 left-0 hidden w-60 border-r border-line bg-[#f5f3ec] lg:block" />}>
        <SidebarData />
      </Suspense>
      <div className="lg:pl-60">
        <main className="app-main mx-auto max-w-5xl px-4 pb-32 pt-8 sm:px-6 lg:pt-10">{children}</main>
      </div>
      <Tareas />
    </>
  );
}
