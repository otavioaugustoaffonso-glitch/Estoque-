import "server-only";
import ExcelJS from "exceljs";
import Papa from "papaparse";

export const IMPORT_COLUMNS = [
  { key: "codigo", label: "Código interno", required: true },
  { key: "nome", label: "Nome", required: true },
  { key: "sku", label: "SKU" },
  { key: "codigo_barras", label: "Código de barras" },
  { key: "categoria", label: "Categoria" },
  { key: "unidade", label: "Unidade" },
  { key: "quantidade_atual", label: "Quantidade atual" },
  { key: "estoque_minimo", label: "Estoque mínimo" },
  { key: "estoque_maximo", label: "Estoque máximo" },
  { key: "estoque_seguranca", label: "Estoque de segurança" },
  { key: "custo_unitario", label: "Custo unitário" },
  { key: "prazo_reposicao", label: "Prazo de reposição (dias)" },
  { key: "consumo_medio_diario", label: "Consumo médio diário" },
  { key: "localizacao", label: "Localização" },
  { key: "descricao", label: "Descrição" },
] as const;

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

const ALIASES: Record<string, string> = {
  codigo_interno: "codigo",
  cod: "codigo",
  produto: "nome",
  descricao_do_produto: "nome",
  ean: "codigo_barras",
  gtin: "codigo_barras",
  un: "unidade",
  unidade_de_medida: "unidade",
  quantidade: "quantidade_atual",
  saldo: "quantidade_atual",
  estoque_atual: "quantidade_atual",
  minimo: "estoque_minimo",
  maximo: "estoque_maximo",
  seguranca: "estoque_seguranca",
  custo: "custo_unitario",
  prazo: "prazo_reposicao",
  prazo_de_reposicao: "prazo_reposicao",
  consumo_medio: "consumo_medio_diario",
  localizacao_fisica: "localizacao",
};

function canonical(header: string) {
  const n = norm(header);
  if (IMPORT_COLUMNS.some((c) => c.key === n)) return n;
  if (ALIASES[n]) return ALIASES[n];
  const byLabel = IMPORT_COLUMNS.find((c) => norm(c.label) === n);
  return byLabel?.key ?? null;
}

export type RawRow = Record<string, string>;

export async function readSpreadsheet(file: File): Promise<RawRow[]> {
  const name = file.name.toLowerCase();
  const buf = Buffer.from(await file.arrayBuffer());
  let table: string[][] = [];
  if (name.endsWith(".csv") || name.endsWith(".txt")) {
    let text = buf.toString("utf8");
    if (text.includes("�")) text = buf.toString("latin1");
    const parsed = Papa.parse<string[]>(text.replace(/^﻿/, ""), { skipEmptyLines: true, delimiter: "" });
    table = parsed.data;
  } else if (name.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    ws?.eachRow({ includeEmpty: false }, (row) => {
      const vals = (row.values as unknown[]).slice(1).map((v) => {
        if (v === null || v === undefined) return "";
        if (typeof v === "object" && v !== null && "text" in v) return String((v as { text: unknown }).text);
        if (typeof v === "object" && v !== null && "result" in v) return String((v as { result: unknown }).result ?? "");
        return String(v);
      });
      table.push(vals);
    });
  } else {
    throw new Error("Formato não suportado. Envie um arquivo .xlsx ou .csv.");
  }
  if (table.length < 2) return [];
  const headers = table[0].map((h) => canonical(String(h)));
  return table.slice(1).map((cells) => {
    const row: RawRow = {};
    headers.forEach((h, i) => {
      if (h) row[h] = String(cells[i] ?? "").trim();
    });
    return row;
  });
}

export function parseNum(v: string | undefined): number | null | typeof NaN {
  if (v === undefined || v.trim() === "") return null;
  const s = v.trim().replace(/\s|R\$/g, "");
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) ? n : NaN;
}
