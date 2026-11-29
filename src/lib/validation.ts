import { z } from "zod";

/** Número opcional vindo de formulário (aceita vírgula decimal). Vazio → null. */
export const optionalNumber = (opts: { min?: number; max?: number; int?: boolean; label: string }) =>
  z.preprocess(
    (v) => {
      if (v === null || v === undefined) return null;
      const s = String(v).trim().replace(/\s/g, "");
      if (s === "") return null;
      const normalized = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
      const n = Number(normalized);
      return Number.isFinite(n) ? n : NaN;
    },
    z
      .number({ message: `${opts.label}: informe um número válido.` })
      .refine((n) => !Number.isNaN(n), `${opts.label}: informe um número válido.`)
      .refine((n) => opts.min === undefined || n >= opts.min, `${opts.label}: valor mínimo ${opts.min}.`)
      .refine((n) => opts.max === undefined || n <= opts.max, `${opts.label}: valor máximo ${opts.max}.`)
      .refine((n) => !opts.int || Number.isInteger(n), `${opts.label}: use um número inteiro.`)
      .nullable(),
  );

export const requiredNumber = (opts: { min?: number; max?: number; int?: boolean; label: string }) =>
  optionalNumber(opts).refine((v) => v !== null, `${opts.label}: campo obrigatório.`) as unknown as z.ZodType<number>;

export const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : typeof v === "string" ? v.trim() : v), z.string().max(max).nullable().optional());

export const uuid = z.string().uuid("Seleção inválida.");
export const optionalUuid = z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());

export function formValues(form: FormData) {
  const out: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string") out[k] = v;
  return out;
}
