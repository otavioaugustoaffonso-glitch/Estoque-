"use server";
import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";
import { parseNum, readSpreadsheet } from "@/lib/import-products";
import { UNITS } from "@/lib/domain";

export type ImportState =
  | { error?: string; errors?: string[]; ok?: string; created?: number; updated?: number; at?: number }
  | undefined;

const MAX_ROWS = 5000;

/**
 * Importa produtos de planilha. Tudo ou nada na validação: se alguma linha
 * tiver erro, nada é gravado e a lista de problemas é exibida.
 * Produtos já existentes (mesmo código interno) têm o cadastro atualizado;
 * o saldo só é lançado para produtos novos (como saldo inicial).
 */
export async function importProductsAction(_: ImportState, form: FormData): Promise<ImportState> {
  const { ctx, error } = await actionContext("manageCatalog");
  if (error !== null) return { error };
  const file = form.get("file");
  const warehouseId = String(form.get("warehouse_id") ?? "");
  if (!(file instanceof File) || file.size === 0) return { error: "Selecione um arquivo." };
  if (file.size > 5 * 1024 * 1024) return { error: "Arquivo maior que 5 MB." };

  let rows;
  try {
    rows = await readSpreadsheet(file);
  } catch (e) {
    return { error: (e as Error).message || "Não foi possível ler o arquivo." };
  }
  if (rows.length === 0) return { error: "A planilha está vazia ou sem cabeçalho." };
  if (rows.length > MAX_ROWS) return { error: `Limite de ${MAX_ROWS} linhas por importação.` };

  const errors: string[] = [];
  const seen = new Set<string>();
  type Parsed = { code: string; record: Record<string, unknown>; qty: number | null; category: string | null };
  const parsed: Parsed[] = [];
  rows.forEach((r, i) => {
    const line = i + 2;
    if (Object.values(r).every((v) => !v)) return;
    const code = (r.codigo ?? "").trim();
    const name = (r.nome ?? "").trim();
    if (!code) errors.push(`Linha ${line}: código interno vazio.`);
    if (!name) errors.push(`Linha ${line}: nome vazio.`);
    if (code && seen.has(code.toLowerCase())) errors.push(`Linha ${line}: código ${code} repetido na planilha.`);
    seen.add(code.toLowerCase());
    const nums: Record<string, number | null> = {};
    for (const k of ["quantidade_atual", "estoque_minimo", "estoque_maximo", "estoque_seguranca", "custo_unitario", "prazo_reposicao", "consumo_medio_diario"]) {
      const n = parseNum(r[k]);
      if (Number.isNaN(n)) errors.push(`Linha ${line}: valor inválido em "${k.replace(/_/g, " ")}" (${r[k]}).`);
      else if (n !== null && n < 0) errors.push(`Linha ${line}: "${k.replace(/_/g, " ")}" não pode ser negativo.`);
      nums[k] = Number.isNaN(n) ? null : (n as number | null);
    }
    if (nums.estoque_maximo !== null && nums.estoque_minimo !== null && nums.estoque_maximo < nums.estoque_minimo) errors.push(`Linha ${line}: estoque máximo menor que o mínimo.`);
    const unitRaw = (r.unidade ?? "").trim();
    const unit = unitRaw ? UNITS.find((u) => u.toLowerCase() === unitRaw.toLowerCase()) ?? unitRaw.slice(0, 12) : "un";
    parsed.push({
      code,
      qty: nums.quantidade_atual,
      category: (r.categoria ?? "").trim() || null,
      record: {
        internal_code: code.slice(0, 60),
        name: name.slice(0, 160),
        sku: r.sku || null,
        barcode: r.codigo_barras || null,
        unit,
        min_stock: nums.estoque_minimo ?? 0,
        max_stock: nums.estoque_maximo,
        safety_stock: nums.estoque_seguranca ?? 0,
        unit_cost: nums.custo_unitario ?? 0,
        lead_time_days: nums.prazo_reposicao,
        manual_daily_consumption: nums.consumo_medio_diario,
        location: r.localizacao || null,
        description: r.descricao || null,
      },
    });
  });
  if (errors.length) return { error: `Nenhum produto foi importado. Corrija ${errors.length} problema(s) e envie novamente.`, errors: errors.slice(0, 50) };

  const supabase = await createClient();
  const cid = ctx.company.id;

  // Categorias: cria as que não existem.
  const { data: cats } = await supabase.from("categories").select("id, name").eq("company_id", cid);
  const catId = new Map((cats ?? []).map((c) => [c.name.toLowerCase(), c.id]));
  const missing = [...new Set(parsed.map((p) => p.category).filter((c): c is string => !!c && !catId.has(c.toLowerCase())))];
  if (missing.length) {
    const { data: created, error: e } = await supabase.from("categories").insert(missing.map((name) => ({ company_id: cid, name: name.slice(0, 80) }))).select("id, name");
    if (e) return { error: friendlyError(e) };
    for (const c of created ?? []) catId.set(c.name.toLowerCase(), c.id);
  }

  const { data: existing } = await supabase.from("products").select("id, internal_code").eq("company_id", cid).in("internal_code", parsed.map((p) => p.code));
  const existingId = new Map((existing ?? []).map((p) => [p.internal_code.toLowerCase(), p.id]));
  let created = 0;
  let updated = 0;
  const withCategory = (p: Parsed) => ({ ...p.record, category_id: p.category ? catId.get(p.category.toLowerCase()) ?? null : null });

  for (const p of parsed.filter((p) => existingId.has(p.code.toLowerCase()))) {
    const { error: e } = await supabase.from("products").update(withCategory(p)).eq("id", existingId.get(p.code.toLowerCase())!);
    if (e) return { error: `Erro ao atualizar ${p.code}: ${friendlyError(e)}. ${updated} atualizados antes do erro.` };
    updated++;
  }
  const news = parsed.filter((p) => !existingId.has(p.code.toLowerCase()));
  for (let i = 0; i < news.length; i += 500) {
    const chunk = news.slice(i, i + 500);
    const { data: ins, error: e } = await supabase
      .from("products")
      .insert(chunk.map((p) => ({ ...withCategory(p), company_id: cid, created_by: ctx.user.id })))
      .select("id, internal_code");
    if (e) return { error: `${friendlyError(e)} ${created} produtos criados antes do erro.` };
    const idByCode = new Map((ins ?? []).map((x) => [x.internal_code.toLowerCase(), x.id]));
    for (const p of chunk) {
      if (p.qty && p.qty > 0 && warehouseId) {
        await supabase.rpc("set_initial_stock", { p_product: idByCode.get(p.code.toLowerCase()), p_warehouse: warehouseId, p_quantity: p.qty, p_unit_cost: p.record.unit_cost });
      }
    }
    created += chunk.length;
  }
  revalidatePath("/", "layout");
  return { ok: `Importação concluída: ${created} produto(s) criado(s) e ${updated} atualizado(s).`, created, updated, at: Date.now() };
}
