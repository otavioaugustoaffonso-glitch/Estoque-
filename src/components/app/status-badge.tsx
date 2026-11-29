import { Badge } from "@/components/ui/badge";
import { STATUS_HINT, STATUS_LABEL, type ForecastStatus } from "@/lib/domain";

const DOT: Record<ForecastStatus, string> = {
  critical: "bg-critical",
  urgent: "bg-urgent",
  attention: "bg-attention",
  normal: "bg-normal",
  inactive: "bg-faint",
};

export function StatusBadge({ status, withHint }: { status: ForecastStatus; withHint?: boolean }) {
  const variant = status === "inactive" ? "neutral" : status;
  return (
    <Badge variant={variant} title={STATUS_HINT[status]}>
      <span className={`size-1.5 rounded-[1px] ${DOT[status]}`} aria-hidden />
      {STATUS_LABEL[status]}
      {withHint && <span className="font-normal opacity-80">· {STATUS_HINT[status]}</span>}
    </Badge>
  );
}

export function StatusDot({ status }: { status: ForecastStatus }) {
  return <span className={`inline-block size-2 rounded-[2px] ${DOT[status]}`} aria-label={STATUS_LABEL[status]} />;
}
