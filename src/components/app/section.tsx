import { cn } from "@/lib/utils";

/** Bloco de conteúdo com borda fina. Evita "cartões" decorativos. */
export function Section({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
  flush,
  id,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  flush?: boolean;
  id?: string;
}) {
  return (
    <section id={id} className={cn("rounded-lg border border-border bg-surface shadow-xs", className)}>
      {(title || actions) && (
        <div className="flex min-h-12 flex-col gap-2 border-b border-border px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div className="min-w-0">
            {title && <h2 className="text-[13.5px] font-semibold text-ink">{title}</h2>}
            {description && <p className="text-[12.5px] text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="no-print flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn(!flush && "p-4", bodyClassName)}>{children}</div>
    </section>
  );
}
