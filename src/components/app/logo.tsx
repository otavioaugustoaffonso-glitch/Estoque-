import { BRAND } from "@/lib/brand";
import { cn } from "@/lib/utils";

/** Marca: um nível (quadro) com o lastro preenchido na base. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={cn("size-5", className)} aria-hidden>
      <rect x="1.5" y="1.5" width="17" height="17" rx="3" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <rect x="4.5" y="11" width="11" height="4.5" rx="1" fill="currentColor" />
      <path d="M4.5 8h11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity=".45" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-ink", className)}>
      <LogoMark className="text-brand" />
      <span className="text-[15px] font-semibold tracking-[-0.02em]">{BRAND.name}</span>
    </span>
  );
}
