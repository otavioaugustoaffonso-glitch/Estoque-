import { NextResponse, type NextRequest } from "next/server";
import { getContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { normalizeForecast, STATUS_LABEL } from "@/lib/domain";
import { buildXlsx, BRL, NUM, xlsxResponse } from "@/lib/xlsx";
import { todayISO } from "@/lib/format";

export async function GET(req: NextRequest) {
  const ctx = await getContext();
  if (!ctx?.company) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const supabase = await createClient();
  let q = supabase.from("product_forecast").select("*").eq("company_id", ctx.company.id);
  if (sp.get("arquivados") !== "1") q = q.eq("active", true);
  if (sp.get("categoria")) q = q.eq("category_id", sp.get("categoria")!);
  if (sp.get("situacao")) q = q.eq("status", sp.get("situacao")!);
  const term = (sp.get("q") ?? "").replace(/[%,()*\\]/g, " ").trim();
  if (term) q = q.or(`name.ilike.*${term}*,internal_code.ilike.*${term}*,sku.ilike.*${term}*`);
  const [{ data }, { data: cats }] = await Promise.all([
    q.order("name").limit(50000),
    supabase.from("categories").select("id, name").eq("company_id", ctx.company.id),
  ]);
  const cat = Object.fromEntries((cats ?? []).map((c) => [c.id, c.name]));
  const rows = (data ?? []).map(normalizeForecast).map((r) => ({
    codigo: r.internal_code,
    nome: r.name,
    sku: r.sku ?? "",
    codigo_barras: r.barcode ?? "",
    categoria: r.category_id ? cat[r.category_id] : "",
    unidade: r.unit,
    situacao: STATUS_LABEL[r.status],
    em_estoque: r.on_hand,
    reservado: r.reserved,
    disponivel: r.available,
    a_caminho: r.on_order,
    estoque_minimo: r.min_stock,
    estoque_maximo: r.max_stock ?? "",
    estoque_seguranca: r.safety_stock,
    consumo_diario: r.daily_consumption,
    prazo_reposicao: r.lead_time_days,
    ponto_reposicao: r.reorder_point,
    dias_ate_acabar: r.days_until_stockout ?? "",
    comprar_ate: r.order_by_date ?? "",
    quantidade_sugerida: r.recommended_qty,
    fornecedor_sugerido: r.suggested_supplier_name ?? "",
    custo_unitario: r.unit_cost,
    valor_estoque: r.stock_value,
    localizacao: r.location ?? "",
  }));
  const buf = await buildXlsx("Produtos", [
    { header: "Código", key: "codigo", width: 12 },
    { header: "Nome", key: "nome", width: 36 },
    { header: "SKU", key: "sku" },
    { header: "Código de barras", key: "codigo_barras" },
    { header: "Categoria", key: "categoria" },
    { header: "Unidade", key: "unidade", width: 9 },
    { header: "Situação", key: "situacao", width: 11 },
    { header: "Em estoque", key: "em_estoque", numFmt: NUM },
    { header: "Reservado", key: "reservado", numFmt: NUM },
    { header: "Disponível", key: "disponivel", numFmt: NUM },
    { header: "A caminho", key: "a_caminho", numFmt: NUM },
    { header: "Estoque mínimo", key: "estoque_minimo", numFmt: NUM },
    { header: "Estoque máximo", key: "estoque_maximo", numFmt: NUM },
    { header: "Estoque de segurança", key: "estoque_seguranca", numFmt: NUM },
    { header: "Consumo médio diário", key: "consumo_diario", numFmt: "0.00" },
    { header: "Prazo de reposição (dias)", key: "prazo_reposicao", numFmt: "0.0" },
    { header: "Ponto de reposição", key: "ponto_reposicao", numFmt: "0.0" },
    { header: "Dias até acabar", key: "dias_ate_acabar", numFmt: "0.0" },
    { header: "Comprar até", key: "comprar_ate" },
    { header: "Quantidade sugerida", key: "quantidade_sugerida", numFmt: NUM },
    { header: "Fornecedor sugerido", key: "fornecedor_sugerido", width: 28 },
    { header: "Custo unitário", key: "custo_unitario", numFmt: BRL },
    { header: "Valor em estoque", key: "valor_estoque", numFmt: BRL },
    { header: "Localização", key: "localizacao" },
  ], rows);
  return xlsxResponse(buf, `produtos-${todayISO()}.xlsx`);
}
