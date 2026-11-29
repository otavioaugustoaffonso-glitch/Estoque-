import Link from "next/link";
import { cn } from "@/lib/utils";

export type Metric = {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: "critical" | "urgent" | "attention" | "normal" | "default";
  href?: string;
};

const TONE: Record<NonNullable<Metric["tone"]>, string> = {
  critical: "text-critical",
  urgent: "text-urgent",
  attention: "text-attention",
  normal: "text-normal",
  default: "text-ink",
};

/** Faixa de indicadores separados por divisórias (sem cartões individuais). */
export function MetricStrip({ metrics, className }: { metrics: Metric[]; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border shadow-xs md:grid-cols-3 xl:grid-cols-6", className)}>
      {metrics.map((m) => {
        const body = (
          <>
            <div className="text-label">{m.label}</div>
            <div className={cn("num mt-1.5 text-[22px] leading-none font-semibold tracking-[-0.02em]", TONE[m.tone ?? "default"])}>{m.value}</div>
            {m.hint && <div className="mt-1.5 text-[12px] text-muted-foreground">{m.hint}</div>}
          </>
        );
        const cls = cn("block bg-surface px-4 py-3.5", m.href && "transition-colors hover:bg-[#fbfbfa]");
        return m.href ? (
          <Link key={m.label} href={m.href} className={cls}>
            {body}
          </Link>
        ) : (
          <div key={m.label} className={cls}>
            {body}
          </div>
        );
      })}
    </div>
  );
}
