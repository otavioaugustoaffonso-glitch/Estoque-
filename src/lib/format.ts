// Formatação centralizada (pt-BR, fuso do servidor America/Sao_Paulo).
export const TZ = "America/Sao_Paulo";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brlCompact = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });
const qtyFmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const dec1 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 1 });
const intFmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const pctFmt = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });

export const money = (v: number | null | undefined) => (v === null || v === undefined ? "—" : brl.format(v));
export const moneyCompact = (v: number | null | undefined) => (v === null || v === undefined ? "—" : brlCompact.format(v));
export const qty = (v: number | null | undefined) => (v === null || v === undefined ? "—" : qtyFmt.format(v));
export const int = (v: number | null | undefined) => (v === null || v === undefined ? "—" : intFmt.format(v));
export const decimal1 = (v: number | null | undefined) => (v === null || v === undefined ? "—" : dec1.format(v));
export const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : pctFmt.format(v));

/** Prazos (ex.: 5,7 dias). */
export function leadDays(v: number | null | undefined) {
  if (v === null || v === undefined) return "—";
  return `${dec1.format(v)} ${v === 1 ? "dia" : "dias"}`;
}

export function days(v: number | null | undefined) {
  if (v === null || v === undefined) return "—";
  const n = Math.max(0, v);
  if (n < 1 && n > 0) return "< 1 dia";
  const r = Math.floor(n);
  return `${intFmt.format(r)} ${r === 1 ? "dia" : "dias"}`;
}

/** "YYYY-MM-DD" de hoje no fuso da empresa (servidor). */
export function todayISO(tz = TZ) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** Data ISO (YYYY-MM-DD) → "12 dez" ou "12 dez 2027" quando de outro ano. */
export function shortDate(iso: string | null | undefined) {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  const sameYear = y === Number(todayISO().slice(0, 4));
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", ...(sameYear ? {} : { year: "numeric" }), timeZone: "UTC" })
    .format(dt)
    .replace(".", "");
}

export function fullDate(iso: string | null | undefined) {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

/** Timestamp → "Hoje, 08:14", "Ontem, 17:02" ou "03/12/2026, 09:10". */
export function when(ts: string | null | undefined) {
  if (!ts) return "—";
  const date = new Date(ts);
  const dayOf = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(date);
  const today = dayOf(new Date());
  const yesterday = dayOf(new Date(Date.now() - 86400000));
  const d = dayOf(date);
  if (d === today) return `Hoje, ${time}`;
  if (d === yesterday) return `Ontem, ${time}`;
  const dateStr = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
  return `${dateStr}, ${time}`;
}

export function daysBetween(fromISO: string, toISO: string) {
  const a = Date.parse(fromISO.slice(0, 10) + "T00:00:00Z");
  const b = Date.parse(toISO.slice(0, 10) + "T00:00:00Z");
  return Math.round((b - a) / 86400000);
}

export function relativeDay(iso: string | null | undefined) {
  if (!iso) return "—";
  const diff = daysBetween(todayISO(), iso);
  if (diff === 0) return "hoje";
  if (diff === 1) return "amanhã";
  if (diff === -1) return "ontem";
  if (diff < 0) return `há ${-diff} dias`;
  return `em ${diff} dias`;
}

export function formatCnpj(v: string | null | undefined) {
  if (!v) return "—";
  const d = v.replace(/\D/g, "");
  if (d.length !== 14) return v;
  return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
}

export function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hour12: false }).format(new Date()));
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}
