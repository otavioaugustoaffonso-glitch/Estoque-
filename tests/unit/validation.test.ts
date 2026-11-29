import { describe, expect, it } from "vitest";
import { optionalNumber, requiredNumber } from "@/lib/validation";
import { friendlyError } from "@/lib/errors";

describe("números vindos de formulários", () => {
  const n = optionalNumber({ min: 0, label: "Valor" });
  it("aceita vírgula decimal e milhar brasileiro", () => {
    expect(n.parse("18,90")).toBe(18.9);
    expect(n.parse("1.234,5")).toBe(1234.5);
    expect(n.parse("7.5")).toBe(7.5);
  });
  it("vazio vira null; texto inválido e negativo são recusados", () => {
    expect(n.parse("")).toBeNull();
    expect(n.safeParse("abc").success).toBe(false);
    expect(n.safeParse("-1").success).toBe(false);
  });
  it("campo obrigatório recusa vazio", () => {
    expect(requiredNumber({ label: "Qtd" }).safeParse("").success).toBe(false);
  });
});

describe("mensagens de erro do banco", () => {
  it("traduz violações conhecidas", () => {
    expect(friendlyError({ code: "23505", message: "duplicate key products_company_id_internal_code_key" })).toMatch(/código interno/);
    expect(friendlyError({ code: "42501", message: "new row violates row-level security policy" })).toMatch(/permissão/);
    expect(friendlyError({ code: "P0001", message: "Saldo insuficiente: disponível 3 no depósito." })).toMatch(/Saldo insuficiente/);
  });
  it("não expõe detalhes técnicos desconhecidos", () => {
    expect(friendlyError({ code: "XX000", message: "internal stack trace" })).not.toMatch(/stack/);
  });
});
