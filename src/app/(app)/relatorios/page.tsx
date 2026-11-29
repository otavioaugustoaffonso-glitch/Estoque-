import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { REPORTS } from "@/lib/reports";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Relatórios" };

export default async function ReportsPage() {
  const ctx = await requirePermission("viewReports");
  const items = [
    { slug: "/movimentacoes", title: "Histórico de movimentações", description: "Todas as entradas, saídas, ajustes e transferências, com filtros e exportação.", locked: false },
    ...REPORTS.map((r) => ({ slug: `/relatorios/${r.slug}`, title: r.title, description: r.description, locked: !!r.feature && !ctx.company.plan.features[r.feature] })),
  ];
  return (
    <>
      <PageHeader title="Relatórios" description="Exporte para Excel ou imprima/salve em PDF a partir de cada relatório." />
      <ul className="overflow-hidden rounded-lg border border-border bg-surface shadow-xs">
        {items.map((r) => (
          <li key={r.slug} className="border-b border-border last:border-0">
            <Link href={r.locked ? "/configuracoes/plano" : r.slug} className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-surface-2/50">
              <div>
                <div className="text-[13.5px] font-medium text-ink">
                  {r.title}
                  {r.locked && (
                    <Badge variant="outline" className="ml-2">
                      Plano Profissional
                    </Badge>
                  )}
                </div>
                <div className="text-[12.5px] text-muted-foreground">{r.description}</div>
              </div>
              <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
