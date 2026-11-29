import "server-only";
import { createClient } from "@/lib/supabase/server";
import { MOVEMENT_LABEL, normalizeForecast, STATUS_LABEL, type MovementType, type PlanFeatures } from "@/lib/domain";
import { todayISO } from "@/lib/format";

export type ReportCol = { key: string; header: string; kind?: "text" | "qty" | "money" | "int" | "pct" | "dec1" | "date" | "datetime"; width?: number };
export type ReportData = { columns: ReportCol[]; rows: Record<string, string | number | null>[]; summary?: { label: string; value: string | number; kind?: ReportCol["kind"] }[] };
export type ReportParams = { de: string; ate: string; dias: number };

export type ReportDef = {
  slug: string;
  title: string;
  description: string;
  period: boolean;
  feature?: keyof PlanFeatures;
  load: (companyId: string, p: ReportParams) => Promise<ReportData>;
};

type DB = Awaited<ReturnType<typeof createClient>>;
const db = () => createClient();

async function rpc<T>(supabase: DB, fn: string, args: Record<string, unknown>): Promise<T[]> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

export const REPORTS: ReportDef[] = [
  {
    slug: "reposicao",
    title: "Previsão de reposição",
    description: "O que comprar, quanto, quando e de quem — e quanto reservar.",
    period: false,
    feature: "forecast",
    async load(cid) {
      const supabase = await db();
      const { data } = await supabase.from("product_forecast").select("*").eq("company_id", cid).eq("active", true).in("status", ["critical", "urgent", "attention"]).order("status_rank").order("order_by_date");
      const rows = (data ?? []).map(normalizeForecast).map((r) => ({
        codigo: r.internal_code,
        produto: r.name,
        situacao: STATUS_LABEL[r.status],
        disponivel: r.available,
        a_caminho: r.on_order,
        consumo: r.daily_consumption,
        dias: r.days_until_stockout,
        prazo: r.lead_time_days,
        comprar_ate: r.order_by_date,
        quantidade: r.recommended_qty,
        fornecedor: r.suggested_supplier_name,
        custo: r.recommended_qty * (r.suggested_unit_price ?? r.unit_cost),
      }));
      return {
        columns: [
          { key: "codigo", header: "Código" },
          { key: "produto", header: "Produto", width: 34 },
          { key: "situacao", header: "Situação" },
          { key: "disponivel", header: "Disponível", kind: "qty" },
          { key: "a_caminho", header: "A caminho", kind: "qty" },
          { key: "consumo", header: "Consumo/dia", kind: "dec1" },
          { key: "dias", header: "Dias até acabar", kind: "dec1" },
          { key: "prazo", header: "Prazo (dias)", kind: "dec1" },
          { key: "comprar_ate", header: "Comprar até", kind: "date" },
          { key: "quantidade", header: "Qtd. sugerida", kind: "qty" },
          { key: "fornecedor", header: "Fornecedor sugerido", width: 28 },
          { key: "custo", header: "Custo estimado", kind: "money" },
        ],
        rows,
        summary: [
          { label: "Produtos", value: rows.length, kind: "int" },
          { label: "Reservar para compras", value: rows.reduce((s, r) => s + r.custo, 0), kind: "money" },
        ],
      };
    },
  },
  {
    slug: "consumo",
    title: "Consumo e giro",
    description: "Quantidade e valor consumidos por produto no período; giro = consumo ÷ saldo atual.",
    period: true,
    feature: "advanced_reports",
    async load(cid, p) {
      const data = await rpc<Record<string, number | string>>(await db(), "report_consumption", { p_company: cid, p_from: p.de, p_to: p.ate });
      const rows = data.map((r) => ({ codigo: r.internal_code as string, produto: r.name as string, unidade: r.unit as string, consumo: Number(r.consumed), valor: Number(r.consumed_value), saidas: Number(r.exits), saldo: Number(r.on_hand), giro: r.turnover === null ? null : Number(r.turnover) }));
      return {
        columns: [
          { key: "codigo", header: "Código" },
          { key: "produto", header: "Produto", width: 34 },
          { key: "unidade", header: "Un." },
          { key: "consumo", header: "Consumido", kind: "qty" },
          { key: "valor", header: "Valor consumido", kind: "money" },
          { key: "saidas", header: "Saídas", kind: "int" },
          { key: "saldo", header: "Saldo atual", kind: "qty" },
          { key: "giro", header: "Giro", kind: "dec1" },
        ],
        rows,
        summary: [{ label: "Valor consumido", value: rows.reduce((s, r) => s + r.valor, 0), kind: "money" }],
      };
    },
  },
  {
    slug: "parados",
    title: "Produtos parados",
    description: "Produtos com saldo e sem nenhuma saída há mais dias que o informado.",
    period: false,
    async load(cid, p) {
      const data = await rpc<Record<string, number | string>>(await db(), "report_idle_products", { p_company: cid, p_days: p.dias });
      const rows = data.map((r) => ({ codigo: r.internal_code as string, produto: r.name as string, saldo: Number(r.on_hand), unidade: r.unit as string, valor: Number(r.stock_value), ultima: r.last_exit_at as string, dias: Number(r.days_idle) }));
      return {
        columns: [
          { key: "codigo", header: "Código" },
          { key: "produto", header: "Produto", width: 34 },
          { key: "saldo", header: "Saldo", kind: "qty" },
          { key: "unidade", header: "Un." },
          { key: "valor", header: "Valor parado", kind: "money" },
          { key: "ultima", header: "Última saída", kind: "datetime" },
          { key: "dias", header: "Dias parado", kind: "int" },
        ],
        rows,
        summary: [{ label: "Capital parado", value: rows.reduce((s, r) => s + r.valor, 0), kind: "money" }],
      };
    },
  },
  {
    slug: "fornecedores",
    title: "Desempenho dos fornecedores",
    description: "Prazo informado × real, entregas no prazo, atrasos e volume comprado.",
    period: false,
    feature: "supplier_compare",
    async load(cid) {
      const supabase = await db();
      const [{ data: perf }, { data: sup }] = await Promise.all([
        supabase.from("supplier_performance").select("*").eq("company_id", cid),
        supabase.from("suppliers").select("id, declared_lead_time_days").eq("company_id", cid),
      ]);
      const declared = Object.fromEntries((sup ?? []).map((s) => [s.id, s.declared_lead_time_days]));
      const rows = (perf ?? []).map((r) => ({
        fornecedor: r.name,
        entregas: r.deliveries,
        prazo_informado: declared[r.supplier_id] != null ? Number(declared[r.supplier_id]) : null,
        prazo_real: r.avg_real_lead_days != null ? Number(r.avg_real_lead_days) : null,
        no_prazo: r.deliveries ? Number(r.on_time_deliveries) / Math.max(1, Number(r.on_time_deliveries) + Number(r.late_deliveries)) : null,
        atraso_medio: r.avg_delay_days != null ? Number(r.avg_delay_days) : null,
        abertos: r.open_orders,
        atrasados: r.late_open_orders,
        comprado: Number(r.purchased_amount),
      }));
      rows.sort((a, b) => (b.no_prazo ?? -1) - (a.no_prazo ?? -1));
      return {
        columns: [
          { key: "fornecedor", header: "Fornecedor", width: 32 },
          { key: "entregas", header: "Entregas", kind: "int" },
          { key: "prazo_informado", header: "Prazo informado", kind: "dec1" },
          { key: "prazo_real", header: "Prazo real", kind: "dec1" },
          { key: "no_prazo", header: "No prazo", kind: "pct" },
          { key: "atraso_medio", header: "Atraso médio (d)", kind: "dec1" },
          { key: "abertos", header: "Pedidos abertos", kind: "int" },
          { key: "atrasados", header: "Atrasados", kind: "int" },
          { key: "comprado", header: "Total comprado", kind: "money" },
        ],
        rows,
      };
    },
  },
  {
    slug: "compras",
    title: "Compras realizadas e custos de aquisição",
    description: "Itens comprados no período, com preço pago e custo total.",
    period: true,
    feature: "purchasing",
    async load(cid, p) {
      const supabase = await db();
      const { data } = await supabase
        .from("purchase_order_items")
        .select("quantity, received_quantity, unit_price, product:products(name, internal_code, unit), order:purchase_orders!inner(number, status, created_at, supplier:suppliers(name))")
        .eq("company_id", cid)
        .neq("order.status", "canceled")
        .gte("order.created_at", `${p.de}T00:00:00-03:00`)
        .lte("order.created_at", `${p.ate}T23:59:59-03:00`)
        .limit(20000);
      const rows = (data ?? []).map((i) => {
        const pr = i.product as unknown as { name: string; internal_code: string; unit: string };
        const o = i.order as unknown as { number: number; created_at: string; supplier: { name: string } };
        return { data: o.created_at, pedido: o.number, fornecedor: o.supplier?.name, codigo: pr.internal_code, produto: pr.name, quantidade: Number(i.quantity), recebido: Number(i.received_quantity), preco: Number(i.unit_price), total: Number(i.quantity) * Number(i.unit_price) };
      });
      rows.sort((a, b) => (a.data < b.data ? 1 : -1));
      return {
        columns: [
          { key: "data", header: "Data", kind: "datetime" },
          { key: "pedido", header: "Pedido", kind: "int" },
          { key: "fornecedor", header: "Fornecedor", width: 28 },
          { key: "codigo", header: "Código" },
          { key: "produto", header: "Produto", width: 32 },
          { key: "quantidade", header: "Quantidade", kind: "qty" },
          { key: "recebido", header: "Recebido", kind: "qty" },
          { key: "preco", header: "Preço unit.", kind: "money" },
          { key: "total", header: "Total", kind: "money" },
        ],
        rows,
        summary: [{ label: "Total comprado", value: rows.reduce((s, r) => s + r.total, 0), kind: "money" }],
      };
    },
  },
  {
    slug: "perdas",
    title: "Perdas e avarias",
    description: "Quantidades e valores perdidos por produto no período.",
    period: true,
    feature: "advanced_reports",
    async load(cid, p) {
      const data = await rpc<Record<string, number | string>>(await db(), "report_losses", { p_company: cid, p_from: p.de, p_to: p.ate });
      const rows = data.map((r) => ({ produto: r.name as string, tipo: MOVEMENT_LABEL[r.type as MovementType], quantidade: Number(r.quantity), unidade: r.unit as string, valor: Number(r.value), ocorrencias: Number(r.occurrences) }));
      return {
        columns: [
          { key: "produto", header: "Produto", width: 34 },
          { key: "tipo", header: "Tipo" },
          { key: "quantidade", header: "Quantidade", kind: "qty" },
          { key: "unidade", header: "Un." },
          { key: "valor", header: "Valor", kind: "money" },
          { key: "ocorrencias", header: "Ocorrências", kind: "int" },
        ],
        rows,
        summary: [{ label: "Valor perdido", value: rows.reduce((s, r) => s + r.valor, 0), kind: "money" }],
      };
    },
  },
  {
    slug: "rupturas",
    title: "Rupturas de estoque",
    description: "Vezes em que uma saída zerou o saldo de um depósito no período.",
    period: true,
    feature: "advanced_reports",
    async load(cid, p) {
      const data = await rpc<Record<string, number | string>>(await db(), "report_stockouts", { p_company: cid, p_from: p.de, p_to: p.ate });
      return {
        columns: [
          { key: "codigo", header: "Código" },
          { key: "produto", header: "Produto", width: 34 },
          { key: "ocorrencias", header: "Rupturas", kind: "int" },
          { key: "ultima", header: "Última", kind: "datetime" },
        ],
        rows: data.map((r) => ({ codigo: r.internal_code as string, produto: r.name as string, ocorrencias: Number(r.occurrences), ultima: r.last_at as string })),
      };
    },
  },
];

export function reportParams(sp: { de?: string; ate?: string; dias?: string }): ReportParams {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const today = todayISO();
  const d30 = new Date(Date.parse(today + "T12:00:00Z") - 29 * 86400000).toISOString().slice(0, 10);
  const de = sp.de && iso.test(sp.de) ? sp.de : d30;
  const ate = sp.ate && iso.test(sp.ate) ? sp.ate : today;
  const dias = Math.min(3650, Math.max(1, Number(sp.dias) || 60));
  return de <= ate ? { de, ate, dias } : { de: ate, ate: de, dias };
}
