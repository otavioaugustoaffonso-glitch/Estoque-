import { NextResponse, type NextRequest } from "next/server";
import { getContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { MOVEMENT_LABEL, type MovementType } from "@/lib/domain";
import { movementQuery } from "@/lib/movement-query";
import { buildXlsx, BRL, NUM, xlsxResponse } from "@/lib/xlsx";
import { todayISO, TZ } from "@/lib/format";

export async function GET(req: NextRequest) {
  const ctx = await getContext();
  if (!ctx?.company) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const sp = Object.fromEntries(req.nextUrl.searchParams.entries());
  const supabase = await createClient();
  const { data } = await movementQuery(supabase, ctx.company.id, sp).limit(50000);
  const ids = [...new Set((data ?? []).map((m) => m.created_by).filter(Boolean))];
  const { data: people } = ids.length ? await supabase.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  const who = Object.fromEntries((people ?? []).map((p) => [p.id, p.full_name || p.email]));
  const dt = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, dateStyle: "short", timeStyle: "short" });
  const rows = (data ?? []).map((m) => {
    const p = m.product as unknown as { name: string; internal_code: string; unit: string };
    return {
      data: dt.format(new Date(m.created_at)),
      codigo: p.internal_code,
      produto: p.name,
      tipo: MOVEMENT_LABEL[m.type as MovementType],
      deposito: (m.warehouse as unknown as { name: string })?.name,
      quantidade: Number(m.quantity),
      unidade: p.unit,
      saldo: Number(m.balance_after),
      custo: m.unit_cost != null ? Number(m.unit_cost) : "",
      justificativa: m.reason ?? "",
      responsavel: (m.created_by && who[m.created_by]) || "Sistema",
    };
  });
  const buf = await buildXlsx("Movimentações", [
    { header: "Data e hora", key: "data", width: 18 },
    { header: "Código", key: "codigo", width: 12 },
    { header: "Produto", key: "produto", width: 34 },
    { header: "Tipo", key: "tipo", width: 24 },
    { header: "Depósito", key: "deposito", width: 20 },
    { header: "Quantidade", key: "quantidade", numFmt: NUM },
    { header: "Unidade", key: "unidade", width: 9 },
    { header: "Saldo após", key: "saldo", numFmt: NUM },
    { header: "Custo unitário", key: "custo", numFmt: BRL },
    { header: "Justificativa", key: "justificativa", width: 36 },
    { header: "Responsável", key: "responsavel", width: 24 },
  ], rows);
  return xlsxResponse(buf, `movimentacoes-${todayISO()}.xlsx`);
}
