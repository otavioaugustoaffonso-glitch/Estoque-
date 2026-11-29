"use client";
import * as React from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { cn } from "@/lib/utils";
import { int, money, moneyCompact, qty, shortDate } from "@/lib/format";

/** Formatos por nome (funções não podem ser passadas do servidor ao cliente). */
export type FormatKey = "qty" | "money" | "moneyCompact" | "int" | "date" | "month";
const FORMATS: Record<FormatKey, (v: never) => string> = {
  qty: (v: number) => qty(v),
  money: (v: number) => money(v),
  moneyCompact: (v: number) => moneyCompact(v),
  int: (v: number) => int(v),
  date: (v: string) => shortDate(v),
  month: (v: string) => {
    const [y, m] = String(v).split("-").map(Number);
    return new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 15))).replace(".", "");
  },
};
const fmt = (k: FormatKey | undefined, v: unknown) => (k ? (FORMATS[k] as (x: unknown) => string)(v) : Number(v).toLocaleString("pt-BR"));

// Paleta categórica validada (design/tokens.css · --lt-chart-*). Ordem fixa.
export const SERIES = ["var(--lt-chart-1)", "var(--lt-chart-2)", "var(--lt-chart-3)", "var(--lt-chart-4)"];

export type SeriesDef = { key: string; label: string; format?: FormatKey };

const nf = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1, notation: "compact" });

function ChartTooltip({ active, payload, label, series, labelFormat }: TooltipContentProps<number, string> & { series: SeriesDef[]; labelFormat?: FormatKey }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-border bg-surface px-3 py-2 text-[12px] shadow-pop">
      <div className="mb-1 font-medium text-ink">{labelFormat ? fmt(labelFormat, String(label)) : String(label)}</div>
      {payload.map((p, i) => {
        const def = series.find((s) => s.key === p.dataKey);
        const v = Number(p.value ?? 0);
        return (
          <div key={String(p.dataKey)} className="flex items-center gap-2 text-ink-2">
            <span className="size-2 rounded-[2px]" style={{ background: SERIES[series.indexOf(def!)] ?? SERIES[i] }} aria-hidden />
            <span className="flex-1">{def?.label ?? String(p.dataKey)}</span>
            <span className="num font-medium text-ink">{fmt(def?.format, v)}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Colunas (1 a 4 séries) com legenda, tooltip e tabela acessível. */
export function ColumnChart({
  data,
  xKey,
  series,
  height = 220,
  xFormat,
  tooltipLabelFormat,
  yFormat,
  className,
  tableLabel,
}: {
  data: Record<string, string | number>[];
  xKey: string;
  series: SeriesDef[];
  height?: number;
  xFormat?: FormatKey;
  tooltipLabelFormat?: FormatKey;
  yFormat?: FormatKey;
  className?: string;
  tableLabel: string;
}) {
  const [showTable, setShowTable] = React.useState(false);
  return (
    <div className={cn("flex flex-col", className)}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        {series.length > 1 ? (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2" aria-label="Legenda">
            {series.map((s, i) => (
              <li key={s.key} className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-[2px]" style={{ background: SERIES[i] }} aria-hidden />
                {s.label}
              </li>
            ))}
          </ul>
        ) : (
          <span />
        )}
        <button type="button" onClick={() => setShowTable((v) => !v)} className="no-print text-[12px] text-muted-foreground hover:text-ink">
          {showTable ? "Ver gráfico" : "Ver tabela"}
        </button>
      </div>
      {showTable ? (
        <div className="max-h-[260px] overflow-auto rounded-md border border-border">
          <table className="w-full text-[12.5px]">
            <caption className="sr-only">{tableLabel}</caption>
            <thead className="sticky top-0 bg-surface-2">
              <tr>
                <th className="px-3 py-1.5 text-left font-medium text-muted-foreground">Período</th>
                {series.map((s) => (
                  <th key={s.key} className="px-3 py-1.5 text-right font-medium text-muted-foreground">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <tr key={String(row[xKey])} className="border-t border-border">
                  <td className="px-3 py-1.5">{tooltipLabelFormat ? fmt(tooltipLabelFormat, String(row[xKey])) : String(row[xKey])}</td>
                  {series.map((s) => (
                    <td key={s.key} className="num px-3 py-1.5 text-right">
                      {fmt(s.format, Number(row[s.key] ?? 0))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ height }} role="img" aria-label={tableLabel}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -12 }} barCategoryGap="22%" barGap={2}>
              <CartesianGrid vertical={false} stroke="var(--lt-border)" strokeWidth={1} />
              <XAxis
                dataKey={xKey}
                tickLine={false}
                axisLine={{ stroke: "var(--lt-border-strong)" }}
                tick={{ fontSize: 11, fill: "var(--lt-muted)" }}
                tickFormatter={xFormat ? (v: string) => fmt(xFormat, v) : undefined}
                interval="preserveStartEnd"
                minTickGap={16}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11, fill: "var(--lt-muted)" }}
                tickFormatter={(v: number) => (yFormat ? fmt(yFormat, v) : nf.format(v))}
                width={52}
                allowDecimals={false}
              />
              <Tooltip
                cursor={{ fill: "var(--lt-surface-2)" }}
                content={(props) => <ChartTooltip {...(props as TooltipContentProps<number, string>)} series={series} labelFormat={tooltipLabelFormat} />}
              />
              {series.map((s, i) => (
                <Bar key={s.key} dataKey={s.key} fill={SERIES[i]} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

