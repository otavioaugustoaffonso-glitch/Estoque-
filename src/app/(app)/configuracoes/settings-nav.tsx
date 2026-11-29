"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function SettingsNav({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Configurações" className="no-print mb-6 flex gap-1 overflow-x-auto border-b border-border">
      {items.map((i) => {
        const active = path === i.href;
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? "page" : undefined}
            className={cn("-mb-px border-b-2 px-3 pb-2.5 text-[13px] font-medium whitespace-nowrap", active ? "border-brand text-ink" : "border-transparent text-muted-foreground hover:text-ink")}
          >
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
