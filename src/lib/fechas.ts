/** Fechas locales como "AAAA-MM-DD" (sin zonas horarias: la app corre en la máquina de quien publica). */
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const hoy = () => iso(new Date());
export const deIso = (s: string) => {
  const [a, m, d] = s.split("-").map(Number);
  return new Date(a, m - 1, d);
};
export const sumar = (s: string, dias: number) => {
  const d = deIso(s);
  d.setDate(d.getDate() + dias);
  return iso(d);
};
/** 1 = lunes … 7 = domingo. */
export const diaIso = (s: string) => ((deIso(s).getDay() + 6) % 7) + 1;
export const esFecha = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(deIso(s)) === s;

const DIA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const mayus = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "Diciembre de 2026" */
export const nombreMes = (s: string) => mayus(`${MES[deIso(s).getMonth()]} de ${deIso(s).getFullYear()}`);
/** "Jueves 26 de noviembre" */
export const fechaLarga = (s: string) => mayus(`${DIA[diaIso(s) - 1]} ${deIso(s).getDate()} de ${MES[deIso(s).getMonth()]}`);
