import * as React from "react";
import { cn } from "@/lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "min-h-20 w-full rounded-md border border-input bg-surface px-3 py-2 text-[13.5px] text-ink outline-none placeholder:text-faint",
        "focus-visible:border-brand focus-visible:shadow-[var(--lt-focus)] disabled:opacity-70 aria-invalid:border-critical",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
