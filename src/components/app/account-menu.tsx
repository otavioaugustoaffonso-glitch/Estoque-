"use client";
import Link from "next/link";
import { Check, ChevronsUpDown, LogOut, Shield, UserRound } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { setActiveCompanyAction, signOutAction } from "@/app/actions/session";
import { cn } from "@/lib/utils";

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

export function CompanySwitcher({
  current,
  companies,
  planName,
}: {
  current: { id: string; name: string };
  companies: { id: string; name: string }[];
  planName: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-[#e9e9e5] focus-visible:shadow-[var(--lt-focus)] outline-none">
        <span className="grid size-7 shrink-0 place-items-center rounded-[5px] bg-ink text-[11px] font-semibold text-white">{initials(current.name)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold text-ink">{current.name}</span>
          <span className="block truncate text-[11.5px] text-muted-foreground">Plano {planName}</span>
        </span>
        <ChevronsUpDown className="size-3.5 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Empresas</DropdownMenuLabel>
        {companies.map((c) => (
          <DropdownMenuItem key={c.id} onSelect={() => c.id !== current.id && setActiveCompanyAction(c.id)}>
            <span className="flex-1 truncate">{c.name}</span>
            {c.id === current.id && <Check className="!text-brand" aria-hidden />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/comecar?nova=1">Cadastrar outra empresa</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function UserMenu({ name, email, roleLabel, compact }: { name: string; email: string; roleLabel: string; compact?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Menu da conta"
        className={cn(
          "flex items-center gap-2.5 rounded-md text-left outline-none hover:bg-[#e9e9e5] focus-visible:shadow-[var(--lt-focus)]",
          compact ? "p-1" : "w-full px-2 py-1.5",
        )}
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand">{initials(name || email)}</span>
        {!compact && (
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] font-medium text-ink">{name || email}</span>
            <span className="block truncate text-[11.5px] text-muted-foreground">{roleLabel}</span>
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={compact ? "end" : "start"} side={compact ? "bottom" : "top"} className="w-60">
        <DropdownMenuLabel>
          <span className="block truncate font-medium text-ink">{name || "Sem nome"}</span>
          <span className="block truncate">{email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/conta">
            <UserRound aria-hidden /> Minha conta
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/privacidade">
            <Shield aria-hidden /> Privacidade
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => signOutAction()}>
          <LogOut aria-hidden /> Sair
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
