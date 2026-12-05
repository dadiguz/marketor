import { Bot } from "lucide-react";

/** Avatar redondo de una persona: su foto de Google, o sus iniciales. El bot lleva un icono. */
export function Avatar({ nombre, foto, tipo, size = 24, className = "" }: { nombre: string; foto?: string | null; tipo?: string; size?: number; className?: string }) {
  const estilo = { width: size, height: size };
  if (tipo === "bot")
    return (
      <span title={nombre} style={estilo} className={`inline-flex shrink-0 items-center justify-center rounded-full bg-[#e9e6dc] text-ink-2 ${className}`}>
        <Bot size={Math.round(size * 0.6)} strokeWidth={1.8} aria-hidden />
      </span>
    );
  if (foto)
    // Las fotos de Google no cargan si se manda el referer.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={foto} alt="" title={nombre} referrerPolicy="no-referrer" style={estilo} className={`inline-block shrink-0 rounded-full object-cover ring-1 ring-black/5 ${className}`} />;
  const ini = nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
  return (
    <span title={nombre} style={{ ...estilo, fontSize: Math.round(size * 0.42) }} className={`inline-flex shrink-0 items-center justify-center rounded-full bg-accent-soft font-medium text-accent ${className}`}>
      {ini}
    </span>
  );
}

/** Avatar con el nombre al lado: "Ana Pérez aprobó". */
export function Persona({ nombre, foto, tipo, accion, size = 20 }: { nombre: string; foto?: string | null; tipo?: string; accion?: string; size?: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 align-middle">
      <Avatar nombre={nombre} foto={foto} tipo={tipo} size={size} />
      <span>
        <span className="font-medium text-ink">{nombre}</span>
        {accion ? <span className="text-ink-2"> {accion}</span> : null}
      </span>
    </span>
  );
}
