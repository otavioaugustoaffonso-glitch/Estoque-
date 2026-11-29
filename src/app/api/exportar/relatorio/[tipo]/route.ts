import { NextResponse, type NextRequest } from "next/server";
import { getContext } from "@/lib/session";
import { can } from "@/lib/domain";
import { REPORTS, reportParams } from "@/lib/reports";
import { buildXlsx, BRL, NUM, xlsxResponse } from "@/lib/xlsx";

const FMT: Record<string, string | undefined> = { qty: NUM, money: BRL, int: "0", pct: "0%", dec1: "0.0" };

export async function GET(req: NextRequest, { params }: { params: Promise<{ tipo: string }> }) {
  const { tipo } = await params;
  const ctx = await getContext();
  if (!ctx?.company) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (!can(ctx.role, "viewReports")) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const def = REPORTS.find((r) => r.slug === tipo);
  if (!def) return NextResponse.json({ error: "Relatório inexistente." }, { status: 404 });
  if (def.feature && !ctx.company.plan.features[def.feature]) return NextResponse.json({ error: "Recurso não incluído no plano." }, { status: 403 });
  const p = reportParams(Object.fromEntries(req.nextUrl.searchParams.entries()));
  const data = await def.load(ctx.company.id, p);
  const rows = data.rows.map((r) => {
    const out: Record<string, unknown> = {};
    for (const c of data.columns) {
      const v = r[c.key];
      out[c.key] = v === null || v === undefined ? "" : c.kind === "datetime" ? new Date(String(v)) : v;
    }
    return out;
  });
  const buf = await buildXlsx(
    def.title,
    data.columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? (c.kind === "datetime" ? 18 : 14), numFmt: c.kind === "datetime" ? "dd/mm/yyyy hh:mm" : FMT[c.kind ?? ""] })),
    rows,
  );
  return xlsxResponse(buf, `${def.slug}-${p.de}-${p.ate}.xlsx`);
}
