import * as React from "react";
import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-9 w-full min-w-0 rounded-md border border-input bg-surface px-3 text-[13.5px] text-ink outline-none transition-[box-shadow,border-color] placeholder:text-faint",
        "focus-visible:border-brand focus-visible:shadow-[var(--lt-focus)] disabled:cursor-not-allowed disabled:bg-surface-2 disabled:opacity-70",
        "aria-invalid:border-critical file:border-0 file:bg-transparent file:text-[13px] file:font-medium",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
