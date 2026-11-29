import { SERIES_1 } from "./chart-colors";

/** Lista com barra horizontal proporcional (ranking). Texto em tokens de texto. */
export function RankBars({
  items,
  format,
  empty = "Sem dados no período.",
}: {
  items: { id: string; label: string; sub?: string; value: number; href?: string }[];
  format: (v: number) => string;
  empty?: string;
}) {
  const max = Math.max(...items.map((i) => i.value), 0);
  if (!items.length || max === 0) return <p className="py-6 text-center text-[13px] text-muted-foreground">{empty}</p>;
  return (
    <ol className="flex flex-col gap-3">
      {items.map((i) => (
        <li key={i.id}>
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            {i.href ? (
              <a href={i.href} className="truncate font-medium text-ink hover:underline">
                {i.label}
              </a>
            ) : (
              <span className="truncate font-medium text-ink">{i.label}</span>
            )}
            <span className="num shrink-0 text-ink-2">{format(i.value)}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-[2px] bg-surface-2">
            <div className="h-full rounded-[2px]" style={{ width: `${(i.value / max) * 100}%`, background: SERIES_1 }} />
          </div>
          {i.sub && <div className="mt-0.5 text-[11.5px] text-muted-foreground">{i.sub}</div>}
        </li>
      ))}
    </ol>
  );
}
