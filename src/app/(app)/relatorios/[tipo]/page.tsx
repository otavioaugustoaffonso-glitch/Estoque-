import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Download } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { REPORTS, reportParams } from "@/lib/reports";
import { fullDate } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/section";
import { EmptyState } from "@/components/app/empty-state";
import { ReportTable, formatCell } from "@/components/app/report-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PrintButton } from "@/app/(print)/print-button";

export const metadata: Metadata = { title: "Relatório" };

export default async function ReportPage({ params, searchParams }: { params: Promise<{ tipo: string }>; searchParams: Promise<{ de?: string; ate?: string; dias?: string }> }) {
  const { tipo } = await params;
  const def = REPORTS.find((r) => r.slug === tipo);
  if (!def) notFound();
  const ctx = await requirePermission("viewReports");
  if (def.feature && !ctx.company.plan.features[def.feature]) redirect(`/configuracoes/plano?recurso=${def.feature}`);
  const p = reportParams(await searchParams);
  const data = await def.load(ctx.company.id, p);
  const qs = new URLSearchParams({ de: p.de, ate: p.ate, dias: String(p.dias) }).toString();

  return (
    <>
      <PageHeader
        back={{ href: "/relatorios", label: "Relatórios" }}
        title={def.title}
        description={def.description}
        meta={
          <span className="text-[12.5px] text-muted-foreground">
            {ctx.company.name} · {def.period ? `${fullDate(p.de)} a ${fullDate(p.ate)}` : def.slug === "parados" ? `sem saída há mais de ${p.dias} dias` : `posição de ${fullDate(p.ate)}`}
          </span>
        }
        actions={
          <>
            <Button variant="outline" asChild>
              <a href={`/api/exportar/relatorio/${def.slug}?${qs}`}>
                <Download aria-hidden /> Excel
              </a>
            </Button>
            <PrintButton />
          </>
        }
      />
      {(def.period || def.slug === "parados") && (
        <form className="no-print mb-4 flex flex-wrap items-end gap-2">
          {def.period ? (
            <>
              <label className="flex flex-col gap-1 text-[12px] text-muted-foreground">
                De
                <Input type="date" name="de" defaultValue={p.de} className="w-40" />
              </label>
              <label className="flex flex-col gap-1 text-[12px] text-muted-foreground">
                Até
                <Input type="date" name="ate" defaultValue={p.ate} className="w-40" />
              </label>
            </>
          ) : (
            <label className="flex flex-col gap-1 text-[12px] text-muted-foreground">
              Dias sem saída
              <Input type="number" name="dias" min={1} max={3650} defaultValue={p.dias} className="w-32" />
            </label>
          )}
          <Button type="submit" variant="secondary">
            Aplicar
          </Button>
          <Button variant="ghost" asChild>
            <Link href={`/relatorios/${def.slug}`}>Padrão</Link>
          </Button>
        </form>
      )}
      {data.summary && (
        <dl className="mb-4 flex flex-wrap gap-x-8 gap-y-2">
          {data.summary.map((s) => (
            <div key={s.label}>
              <dt className="text-label">{s.label}</dt>
              <dd className="num text-[20px] font-semibold tracking-[-0.02em] text-ink">{formatCell(s.value, s.kind)}</dd>
            </div>
          ))}
        </dl>
      )}
      <Section flush>{data.rows.length === 0 ? <EmptyState title="Sem dados para os filtros escolhidos" /> : <ReportTable data={data} />}</Section>
    </>
  );
}
