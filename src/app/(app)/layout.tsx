import Link from "next/link";
import { requireContext } from "@/lib/session";
import { getAlertCount } from "@/lib/queries";
import { ROLE_LABEL, SUBSCRIPTION_LABEL } from "@/lib/domain";
import { APP_ENV } from "@/lib/env";
import { shortDate } from "@/lib/format";
import { Logo } from "@/components/app/logo";
import { MobileTabBar, SidebarNav } from "@/components/app/app-nav";
import { CompanySwitcher, UserMenu } from "@/components/app/account-menu";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireContext();
  const alertCount = await getAlertCount(ctx.company.id);
  const companies = ctx.memberships.map((m) => ({ id: m.company.id, name: m.company.name }));
  const isDemo = ctx.company.is_demo || APP_ENV === "demo";
  const status = ctx.company.subscription_status;

  return (
    <div className="min-h-dvh lg:pl-[var(--lt-sidebar-w)]">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-[var(--lt-sidebar-w)] flex-col border-r border-border bg-sidebar px-3 py-3 lg:flex">
        <div className="px-2 pt-1 pb-4">
          <Link href="/painel" aria-label="Ir para o painel">
            <Logo />
          </Link>
        </div>
        <div className="mb-4">
          <CompanySwitcher current={{ id: ctx.company.id, name: ctx.company.name }} companies={companies} planName={ctx.company.plan.name} />
        </div>
        <SidebarNav alertCount={alertCount} isPlatformAdmin={ctx.isPlatformAdmin} />
        <div className="border-t border-border pt-2">
          <UserMenu name={ctx.profile.full_name} email={ctx.user.email} roleLabel={ROLE_LABEL[ctx.role]} />
        </div>
      </aside>

      <header className="no-print sticky top-0 z-30 flex h-[var(--lt-topbar-h)] items-center justify-between gap-3 border-b border-border bg-surface/95 px-4 backdrop-blur lg:hidden">
        <Link href="/painel" aria-label="Ir para o painel">
          <Logo />
        </Link>
        <div className="flex min-w-0 items-center gap-1">
          <span className="truncate text-[12.5px] text-muted-foreground">{ctx.company.name}</span>
          <UserMenu name={ctx.profile.full_name} email={ctx.user.email} roleLabel={ROLE_LABEL[ctx.role]} compact />
        </div>
      </header>

      {(isDemo || status !== "active") && (
        <div className="no-print border-b border-border bg-surface px-4 py-2 text-[12.5px] text-ink-2 lg:px-8">
          {isDemo ? (
            <span>
              <strong className="font-semibold">Ambiente de demonstração.</strong> Os dados desta empresa são fictícios e servem apenas para avaliação.
            </span>
          ) : status === "trialing" ? (
            <span>
              Período de avaliação do plano {ctx.company.plan.name}
              {ctx.company.trial_ends_at ? ` até ${shortDate(ctx.company.trial_ends_at)}` : ""}.{" "}
              {ctx.role === "admin" && (
                <Link href="/configuracoes/plano" className="font-medium text-brand hover:underline">
                  Ver planos
                </Link>
              )}
            </span>
          ) : (
            <span className={status === "canceled" ? "text-critical" : ""}>
              Assinatura: {SUBSCRIPTION_LABEL[status]}. {!ctx.company.writable && "O acesso está somente para leitura."}
            </span>
          )}
        </div>
      )}

      <main className="print-full mx-auto max-w-[1360px] px-4 pt-6 pb-24 lg:px-8 lg:pt-8 lg:pb-12">{children}</main>
      <MobileTabBar alertCount={alertCount} isPlatformAdmin={ctx.isPlatformAdmin} />
    </div>
  );
}
