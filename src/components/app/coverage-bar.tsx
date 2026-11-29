import { cn } from "@/lib/utils";
import { days as fmtDays, leadDays } from "@/lib/format";
import type { ForecastStatus } from "@/lib/domain";

const FILL: Record<ForecastStatus, string> = {
  critical: "bg-critical",
  urgent: "bg-urgent",
  attention: "bg-attention",
  normal: "bg-normal",
  inactive: "bg-faint",
};

/**
 * Régua de cobertura: quantos dias o estoque disponível dura (barra) frente ao
 * prazo de reposição do fornecedor (marca vertical). Se a barra não alcança a
 * marca, o produto acaba antes de uma nova compra chegar.
 */
export function CoverageBar({
  daysLeft,
  leadTime,
  status,
  className,
  showLabel = true,
}: {
  daysLeft: number | null;
  leadTime: number;
  status: ForecastStatus;
  className?: string;
  showLabel?: boolean;
}) {
  if (daysLeft === null) {
    return <span className={cn("text-[12.5px] text-muted-foreground", className)}>Sem consumo</span>;
  }
  const scale = Math.max(leadTime * 2, 30);
  const fill = Math.min(100, (Math.max(0, daysLeft) / scale) * 100);
  const mark = Math.min(100, (leadTime / scale) * 100);
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div
        className="relative h-1.5 w-24 shrink-0 rounded-[2px] bg-surface-2"
        role="img"
        aria-label={`Cobertura de ${fmtDays(daysLeft)}; prazo de reposição de ${leadDays(leadTime)}`}
      >
        <div className={cn("absolute inset-y-0 left-0 rounded-[2px]", FILL[status])} style={{ width: `${fill}%` }} />
        <div className="absolute -top-1 -bottom-1 w-px bg-ink" style={{ left: `${mark}%` }} aria-hidden />
      </div>
      {showLabel && (
        <span className="num text-[12.5px] whitespace-nowrap text-ink-2">
          {daysLeft > scale ? `> ${Math.floor(scale)} dias` : fmtDays(daysLeft)}
        </span>
      )}
    </div>
  );
}
