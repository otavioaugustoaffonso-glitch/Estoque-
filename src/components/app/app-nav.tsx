"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { NAV_MAIN, NAV_PLATFORM, NAV_SECONDARY, type NavItem } from "./nav-items";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

function Item({ item, active, badge }: { item: NavItem; active: boolean; badge?: number }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-medium transition-colors",
        active ? "bg-surface text-ink shadow-xs ring-1 ring-border" : "text-ink-2 hover:bg-[#e9e9e5] hover:text-ink",
      )}
    >
      <Icon className={cn("size-4", active ? "text-brand" : "text-muted-foreground group-hover:text-ink-2")} aria-hidden />
      <span className="flex-1">{item.label}</span>
      {!!badge && badge > 0 && (
        <span className="num rounded-sm bg-critical-bg px-1.5 text-[11px] leading-[18px] font-semibold text-critical">{badge}</span>
      )}
    </Link>
  );
}

export function SidebarNav({ alertCount, isPlatformAdmin }: { alertCount: number; isPlatformAdmin: boolean }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Navegação principal" className="flex flex-1 flex-col gap-5">
      <div className="flex flex-col gap-0.5">
        {NAV_MAIN.map((i) => (
          <Item key={i.href} item={i} active={isActive(pathname, i.href)} badge={i.badgeKey === "alerts" ? alertCount : undefined} />
        ))}
      </div>
      <div className="flex flex-col gap-0.5">
        <div className="text-label px-2.5 pb-1">Gestão</div>
        {NAV_SECONDARY.map((i) => (
          <Item key={i.href} item={i} active={isActive(pathname, i.href)} />
        ))}
        {isPlatformAdmin && <Item item={NAV_PLATFORM} active={isActive(pathname, NAV_PLATFORM.href)} />}
      </div>
    </nav>
  );
}

const MOBILE_TABS = ["/painel", "/alertas", "/produtos", "/movimentacoes"];

export function MobileTabBar({ alertCount, isPlatformAdmin }: { alertCount: number; isPlatformAdmin: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const tabs = NAV_MAIN.filter((i) => MOBILE_TABS.includes(i.href));
  const more = [...NAV_MAIN.filter((i) => !MOBILE_TABS.includes(i.href)), ...NAV_SECONDARY, ...(isPlatformAdmin ? [NAV_PLATFORM] : [])];
  const moreActive = more.some((i) => isActive(pathname, i.href));

  // Fecha o menu ao navegar (ajuste de estado durante a renderização).
  const [lastPath, setLastPath] = React.useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }

  return (
    <>
      <nav
        aria-label="Navegação"
        className="no-print fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = isActive(pathname, t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={cn("relative flex h-14 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium", active ? "text-brand" : "text-muted-foreground")}
            >
              <Icon className="size-5" aria-hidden />
              {t.label === "Movimentações" ? "Movimentar" : t.label}
              {t.badgeKey === "alerts" && alertCount > 0 && (
                <span className="num absolute top-1.5 left-1/2 ml-2 rounded-sm bg-critical px-1 text-[10px] leading-4 font-semibold text-white">{alertCount}</span>
              )}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={cn("flex h-14 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium", moreActive ? "text-brand" : "text-muted-foreground")}
        >
          <MoreHorizontal className="size-5" aria-hidden />
          Mais
        </button>
      </nav>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="pb-[env(safe-area-inset-bottom)]">
          <div className="px-4 pt-4 pb-2">
            <DialogTitle>Mais opções</DialogTitle>
          </div>
          <div className="flex flex-col gap-0.5 px-2 pb-4">
            {more.map((i) => {
              const Icon = i.icon;
              return (
                <Link key={i.href} href={i.href} className="flex h-11 items-center gap-3 rounded-md px-3 text-[14px] font-medium text-ink hover:bg-surface-2">
                  <Icon className="size-[18px] text-muted-foreground" aria-hidden />
                  {i.label}
                </Link>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
