import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-sm px-1.5 py-px text-[11.5px] font-medium whitespace-nowrap leading-[18px]",
  {
    variants: {
      variant: {
        neutral: "bg-surface-2 text-ink-2",
        outline: "border border-border text-ink-2",
        brand: "bg-brand-soft text-brand",
        critical: "bg-critical-bg text-critical",
        urgent: "bg-urgent-bg text-urgent",
        attention: "bg-attention-bg text-attention",
        normal: "bg-normal-bg text-normal",
        info: "bg-info-bg text-info",
      },
    },
    defaultVariants: { variant: "neutral" },
  },
);

function Badge({ className, variant, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
