import { EsqueletoCalendario } from "@/components/skeleton";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { marcaDe } from "@/lib/queries";
import { estadoDe, listarPosts, postsEntre } from "@/lib/posts";
import { huecosSemana, postsDePropuesta, propuestaAbierta, semanas } from "@/lib/propuestas";
import { redesDe, REDES } from "@/lib/marca";
import { deIso, diaIso, fechaLarga, hoy, iso, nombreMes, sumar } from "@/lib/fechas";
import { PageTitle, Section, RED_COLOR } from "@/components/ui";
import { AutoRefresh } from "@/components/client";
import { SemanaForm } from "./forms";
import { Pestanas } from "./pestanas";
import { PostCard } from "@/components/post-card";
import { Avatar } from "@/components/persona";
import { PersonaFilter } from "@/components/persona-filter";
import { deParam, equipo } from "@/lib/responsables";
import { quienSiHay } from "@/lib/sesion";
import { avisoDePost, conexionesDe } from "@/lib/cuentas";

const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

async function Contenido({ params, searchParams }: PageProps<"/marcas/[slug]/calendario">) {
  const { slug } = await params;
  const sp = await searchParams;
  const b = await marcaDe(slug);
  if (!b) notFound();
  const mes = typeof sp.mes === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes) ? sp.mes : hoy().slice(0, 7);
  const primero = `${mes}-01`;
  const inicio = sumar(primero, 1 - diaIso(primero));
  const d = deIso(primero);
  const ultimo = iso(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  const fin = sumar(ultimo, 7 - diaIso(ultimo));
  const dias: string[] = [];
  for (let f = inicio; f <= fin; f = sumar(f, 1)) dias.push(f);
  const [miembros, yo] = await Promise.all([equipo(), quienSiHay()]);
  const de = deParam(sp.de, miembros);
  // Los días que faltan se calculan con todos los posts; con filtro solo se muestran los de esa persona.
  const todos = await postsEntre(b.id, inicio, fin);
  const posts = de === null ? todos : await postsEntre(b.id, inicio, fin, de);
  const cadencia = (await redesDe(b.id)).filter((r) => r.activa);
  const sinFecha = (await listarPosts(b.id, de)).filter((p) => !p.fecha && p.estado !== "publicado");
  const conDe = (q: string) => (de === null ? q : `${q}${q.includes("?") ? "&" : "?"}de=${de}`);
  const base = `/marcas/${b.slug}`;
  const abierta = await propuestaAbierta(b.id);
  const conexiones = await conexionesDe(b.id);
  const otroMes = (n: number) => iso(new Date(d.getFullYear(), d.getMonth() + n, 1)).slice(0, 7);

  return (
    <>
      {posts.some((p) => p.estado === "generando") && <AutoRefresh seconds={4} />}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle info="Para mover un post, ábrelo y cambia su fecha.">
          {nombreMes(primero)}
        </PageTitle>
        <nav className="flex gap-2" aria-label="Cambiar de mes">
          <Link href={conDe(`${base}/calendario?mes=${otroMes(-1)}`)} className="btn">← Mes anterior</Link>
          <Link href={conDe(`${base}/calendario`)} className="btn">Hoy</Link>
          <Link href={conDe(`${base}/calendario?mes=${otroMes(1)}`)} className="btn">Mes siguiente →</Link>
        </nav>
      </div>
      <Pestanas base={base} propuesta={abierta ? (await postsDePropuesta(abierta.id)).length : null} actual="mes" />
      <div className="mb-5">
        <PersonaFilter equipo={miembros} yo={yo?.id ?? null} activo={de} ruta={`${base}/calendario`} query={typeof sp.mes === "string" && sp.mes === mes ? { mes } : {}} />
      </div>
      {abierta ? (
        <div className="card mb-6 flex flex-wrap items-center justify-between gap-3 p-4" data-tutorial="proponer-semana">
          <p className="text-sm">Hay una propuesta abierta para la semana del {fechaLarga(abierta.semana).toLowerCase()}. Revísala y acéptala para que entre al calendario.</p>
          <Link href={`${base}/calendario/propuesta`} className="btn btn-primary">Ver propuesta</Link>
        </div>
      ) : (
        <SemanaForm slug={b.slug} semanas={await Promise.all(semanas(8).map(async (l) => ({ lunes: l, label: `Del ${fechaLarga(l).toLowerCase()} al ${fechaLarga(sumar(l, 6)).toLowerCase()}`, faltan: (await huecosSemana(b.id, l)).length })))} />
      )}

      <div className="-mx-4 overflow-x-auto px-4 lg:-mx-0 lg:px-0">
        <div className="card min-w-[760px] overflow-hidden" data-tutorial="calendario-mes">
          <div className="grid grid-cols-7 border-b border-line bg-[#f5f3ec] text-xs font-medium uppercase tracking-wider text-ink-2">
            {DIAS.map((x) => <div key={x} className="px-2 py-2">{x}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {dias.map((f) => {
              const delDia = posts.filter((p) => p.fecha === f);
              const fuera = f.slice(0, 7) !== mes;
              const faltan = f >= hoy() ? cadencia.filter((r) => r.dias.includes(diaIso(f)) && !todos.some((p) => p.fecha === f && p.red === r.red && p.estado !== "fallido")) : [];
              return (
                <div key={f} className={`min-h-28 border-b border-r border-line p-1.5 [&:nth-child(7n)]:border-r-0 ${fuera ? "bg-[#faf9f5] text-ink-3" : ""}`}>
                  <div className="mb-1 flex items-center justify-between px-0.5">
                    <span className={`text-xs ${f === hoy() ? "rounded-full bg-accent px-1.5 py-0.5 font-medium text-white" : ""}`}>
                      {f === hoy() ? `Hoy ${deIso(f).getDate()}` : deIso(f).getDate()}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {delDia.map((p) => {
                      const e = estadoDe(p);
                      const c = RED_COLOR[p.red] ?? RED_COLOR.x;
                      const aviso = avisoDePost(p, conexiones, b);
                      const titulo = [p.responsable_nombre ? `Lo lleva ${p.responsable_nombre}` : "", aviso?.texto ?? ""].filter(Boolean).join(". ");
                      return (
                        <Link key={p.id} data-post={p.id} href={`${base}/posts/${p.id}`} title={titulo || undefined} className="block rounded-md px-1.5 py-1 text-[11px] leading-snug hover:brightness-95" style={{ background: c.bg, color: c.fg }}>
                          <span className="font-medium">{REDES[p.red]} {p.hora ?? ""}</span>
                          <span className="block truncate">{p.titulo || "Sin título"}</span>
                          <span className="flex items-center gap-1">
                            <span className="min-w-0 flex-1 truncate opacity-80">{e.label}{aviso ? <span className="font-medium"> · no sale solo</span> : null}</span>
                            {p.responsable_nombre && <Avatar nombre={p.responsable_nombre} foto={p.responsable_foto} size={14} />}
                          </span>
                        </Link>
                      );
                    })}
                    {faltan.map((r) => (
                      <div key={r.red} className="rounded-md border border-dashed border-line-strong px-1.5 py-1 text-[11px] text-ink-3">Falta {REDES[r.red]}</div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {sinFecha.length > 0 && (
        <div className="mt-10">
          <Section title={`Sin fecha (${sinFecha.length})`}>
            <div className="space-y-3">{sinFecha.map((p) => <PostCard key={p.id} slug={b.slug} post={p} />)}</div>
          </Section>
        </div>
      )}
    </>
  );
}

export default function Page(props: PageProps<"/marcas/[slug]/calendario">) {
  return (
    <Suspense fallback={<EsqueletoCalendario />}>
      <Contenido {...props} />
    </Suspense>
  );
}
