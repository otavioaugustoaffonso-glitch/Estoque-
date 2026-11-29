import { NextResponse } from "next/server";
import { getContext } from "@/lib/session";
import { IMPORT_COLUMNS } from "@/lib/import-products";
import { buildXlsx, xlsxResponse } from "@/lib/xlsx";

export async function GET() {
  const ctx = await getContext();
  if (!ctx?.company) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const buf = await buildXlsx(
    "Produtos",
    IMPORT_COLUMNS.map((c) => ({ header: c.label, key: c.key, width: Math.max(14, c.label.length + 2) })),
    [],
  );
  return xlsxResponse(buf, "modelo-importacao-produtos.xlsx");
}
