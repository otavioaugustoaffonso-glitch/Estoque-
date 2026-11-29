import Link from "next/link";
import type { ForecastRow } from "@/lib/domain";
import { leadDays, money, qty, relativeDay, shortDate, todayISO } from "@/lib/format";
import { StatusBadge } from "@/components/app/status-badge";
import { CoverageBar } from "@/components/app/coverage-bar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

function OrderBy({ date }: { date: string | null }) {
  if (!date) return <span className="text-muted-foreground">—</span>;
  const overdue = date <= todayISO();
  return (
    <span className={overdue ? "font-medium text-critical" : "text-ink"}>
      {overdue ? "Hoje" : shortDate(date)}
      {!overdue && <span className="ml-1 text-[11.5px] text-muted-foreground">({relativeDay(date)})</span>}
    </span>
  );
}

/** Tabela da fila de reposição: o que, quanto, quando e de quem comprar. */
export function ReplenishmentTable({
  rows,
  compact,
  showSupplier = true,
  selected,
  onToggle,
}: {
  rows: ForecastRow[];
  compact?: boolean;
  showSupplier?: boolean;
  selected?: Set<string>;
  onToggle?: (id: string) => void;
}) {
  const selectable = !!selected && !!onToggle;
  return (
    <>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {selectable && <TableHead className="w-8" aria-label="Selecionar" />}
              <TableHead>Produto</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead className="text-right">Disponível</TableHead>
              <TableHead>Cobertura × prazo</TableHead>
              <TableHead>Comprar até</TableHead>
              <TableHead className="text-right">Sugerido</TableHead>
              {showSupplier && !compact && <TableHead>Fornecedor sugerido</TableHead>}
              {!compact && <TableHead className="text-right">Custo estimado</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.product_id} data-state={selected?.has(r.product_id) ? "selected" : undefined} className="data-[state=selected]:bg-brand-soft/40">
                {selectable && (
                  <TableCell className="w-8 pr-0">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--lt-brand)]"
                      aria-label={`Selecionar ${r.name}`}
                      checked={selected!.has(r.product_id)}
                      disabled={r.recommended_qty <= 0}
                      onChange={() => onToggle!(r.product_id)}
                    />
                  </TableCell>
                )}
                <TableCell className="max-w-[240px]">
                  <Link href={`/produtos/${r.product_id}`} className="block truncate font-medium text-ink hover:underline">
                    {r.name}
                  </Link>
                  <span className="num text-[12px] text-muted-foreground">{r.internal_code}</span>
                </TableCell>
                <TableCell>
                  <StatusBadge status={r.status} />
                </TableCell>
                <TableCell className="num text-right">
                  {qty(r.available)} <span className="text-muted-foreground">{r.unit}</span>
                  {r.on_order > 0 && <div className="text-[11.5px] text-info">+{qty(r.on_order)} a caminho</div>}
                </TableCell>
                <TableCell>
                  <CoverageBar daysLeft={r.days_until_stockout} leadTime={r.lead_time_days} status={r.status} />
                  <div className="num mt-0.5 text-[11.5px] text-muted-foreground">prazo {leadDays(r.lead_time_days)}</div>
                </TableCell>
                <TableCell className="num whitespace-nowrap">
                  <OrderBy date={r.order_by_date} />
                </TableCell>
                <TableCell className="num text-right font-medium">
                  {r.recommended_qty > 0 ? (
                    <>
                      {qty(r.recommended_qty)} <span className="font-normal text-muted-foreground">{r.unit}</span>
                    </>
                  ) : (
                    <span className="font-normal text-muted-foreground">—</span>
                  )}
                  {compact && showSupplier && r.suggested_supplier_name && (
                    <div className="max-w-[160px] truncate text-[11.5px] font-normal text-muted-foreground" title={r.suggested_supplier_name}>
                      {r.suggested_supplier_name}
                    </div>
                  )}
                </TableCell>
                {showSupplier && !compact && (
                  <TableCell className="max-w-[180px] truncate">
                    {r.suggested_supplier_id ? (
                      <Link href={`/fornecedores/${r.suggested_supplier_id}`} className="text-ink-2 hover:underline">
                        {r.suggested_supplier_name}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">Sem fornecedor</span>
                    )}
                  </TableCell>
                )}
                {!compact && (
                  <TableCell className="num text-right">
                    {r.recommended_qty > 0 ? money(r.recommended_qty * (r.suggested_unit_price ?? r.unit_cost)) : "—"}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <ul className="md:hidden">
        {rows.map((r) => (
          <li key={r.product_id} className="border-b border-border last:border-0">
            <Link href={`/produtos/${r.product_id}`} className="block px-4 py-3 active:bg-surface-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-medium text-ink">{r.name}</div>
                  <div className="num text-[12px] text-muted-foreground">
                    {qty(r.available)} {r.unit} disponíveis{r.on_order > 0 ? ` · +${qty(r.on_order)} a caminho` : ""}
                  </div>
                </div>
                <StatusBadge status={r.status} />
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-3">
                <CoverageBar daysLeft={r.days_until_stockout} leadTime={r.lead_time_days} status={r.status} />
                {r.recommended_qty > 0 && (
                  <span className="num text-[12.5px] text-ink-2">
                    Comprar <strong className="font-semibold text-ink">{qty(r.recommended_qty)}</strong> até <OrderBy date={r.order_by_date} />
                  </span>
                )}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
