import type { ReportCol, ReportData } from "@/lib/reports";
import { decimal1, fullDate, int, money, pct, qty, when } from "@/lib/format";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function formatCell(v: string | number | null | undefined, kind: ReportCol["kind"]) {
  if (v === null || v === undefined || v === "") return "—";
  switch (kind) {
    case "qty":
      return qty(Number(v));
    case "money":
      return money(Number(v));
    case "int":
      return int(Number(v));
    case "pct":
      return pct(Number(v));
    case "dec1":
      return decimal1(Number(v));
    case "date":
      return fullDate(String(v));
    case "datetime":
      return when(String(v));
    default:
      return String(v);
  }
}

const isNum = (k: ReportCol["kind"]) => k && k !== "text" && k !== "date" && k !== "datetime";

export function ReportTable({ data }: { data: ReportData }) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {data.columns.map((c) => (
            <TableHead key={c.key} className={isNum(c.kind) ? "text-right" : undefined}>
              {c.header}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.rows.map((r, i) => (
          <TableRow key={i}>
            {data.columns.map((c) => (
              <TableCell key={c.key} className={isNum(c.kind) ? "num text-right" : c.kind === "date" || c.kind === "datetime" ? "num whitespace-nowrap" : undefined}>
                {formatCell(r[c.key], c.kind)}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
