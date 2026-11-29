import type { Metadata } from "next";
import Link from "next/link";
import { requireContext } from "@/lib/session";
import { getForecast, getWarehouses } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";
import { can, STATUS_HINT, STATUS_LABEL, type ForecastStatus } from "@/lib/domain";
import { int, money, shortDate, todayISO, daysBetween } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/section";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AlertQueue } from "./alert-queue";

export const metadata: Metadata = { title: "Alertas" };

const LEVELS: ForecastStatus[] = ["critical", "urgent", "attention"];
const TONE: Record<string, string> = { critical: "text-critical", urgent: "text-urgent", attention: "text-attention" };

export default async function AlertsPage({ searchParams }: { searchParams: Promise<{ nivel?: string }> }) {
  const ctx = await requireContext();
  const sp = await searchParams;
  const supabase = await createClient();
  const [forecast, warehouses, { data: lateOrders }] = await Promise.all([
    getForecast(ctx.company.id),
    getWarehouses(ctx.company.id),
    supabase
      .from("purchase_orders")
      .select("id, number, expected_at, total_amount, supplier:suppliers(id, name)")
      .eq("company_id", ctx.company.id)
      .in("status", ["sent", "partially_received"])
      .lt("expected_at", todayISO())
      .order("expected_at"),
  ]);
  const features = ctx.company.plan.features;
  // Plano Básico: alertas básicos (estoque mínimo). Previsão completa nos demais planos.
  const relevant = features.forecast
    ? forecast.filter((f) => LEVELS.includes(f.status))
    : forecast.filter((f) => f.min_stock > 0 && f.available <= f.min_stock).map((f) => ({ ...f, status: (f.available <= 0 ? "critical" : "urgent") as ForecastStatus }));
  const level = LEVELS.includes(sp.nivel as ForecastStatus) ? (sp.nivel as ForecastStatus) : null;
  const rows = level ? relevant.filter((r) => r.status === level) : relevant;
  const counts = Object.fromEntries(LEVELS.map((l) => [l, relevant.filter((r) => r.status === l).length]));
  const today = todayISO();

  return (
    <>
      <PageHeader
        title="Central de alertas"
        description={features.forecast ? "Produtos que precisam de compra, classificados pelo risco de faltar." : "Produtos abaixo do estoque mínimo. A previsão por consumo e prazo está disponível no plano Profissional."}
        actions={
          ctx.role === "admin" && (
            <Button variant="outline" asChild>
              <Link href="/configuracoes/alertas">Notificações</Link>
            </Button>
          )
        }
      />

      <nav aria-label="Filtrar por nível" className="mb-4 flex flex-wrap gap-1.5">
        <Link
          href="/alertas"
          className={cn("rounded-md border px-3 py-1.5 text-[13px] font-medium", !level ? "border-ink bg-ink text-white" : "border-border bg-surface text-ink-2 hover:bg-surface-2")}
        >
          Todos <span className="num ml-1 opacity-70">{int(relevant.length)}</span>
        </Link>
        {LEVELS.map((l) => (
          <Link
            key={l}
            href={`/alertas?nivel=${l}`}
            title={STATUS_HINT[l]}
            className={cn("rounded-md border px-3 py-1.5 text-[13px] font-medium", level === l ? "border-ink bg-ink text-white" : "border-border bg-surface text-ink-2 hover:bg-surface-2")}
          >
            {STATUS_LABEL[l]} <span className={cn("num ml-1", level === l ? "opacity-70" : TONE[l])}>{int(counts[l])}</span>
          </Link>
        ))}
      </nav>

      <div className="grid gap-6">
        <Section flush>
          {rows.length === 0 ? (
            <EmptyState title="Nenhum alerta" description="Nenhum produto nesta classificação. O sistema reavalia a cada movimentação." />
          ) : (
            <AlertQueue
              rows={rows}
              canOrder={features.purchasing && can(ctx.role, "createPurchaseOrder")}
              showSupplier={features.supplier_compare}
              warehouses={warehouses.filter((w) => w.active).map((w) => ({ id: w.id, name: w.name, is_default: w.is_default }))}
            />
          )}
        </Section>

        {(lateOrders ?? []).length > 0 && (
          <Section title="Entregas atrasadas" description="Pedidos enviados cuja data prevista já passou" flush>
            <ul>
              {(lateOrders ?? []).map((o) => {
                const sup = o.supplier as unknown as { id: string; name: string };
                return (
                  <li key={o.id} className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5 text-[13px] last:border-0">
                    <div>
                      <Link href={`/compras/${o.id}`} className="font-medium text-ink hover:underline">
                        Pedido nº {o.number}
                      </Link>{" "}
                      <span className="text-muted-foreground">· {sup?.name}</span>
                    </div>
                    <div className="num text-right">
                      <span className="text-critical">{daysBetween(o.expected_at!, today)} dias de atraso</span>
                      <span className="ml-2 text-muted-foreground">previsto {shortDate(o.expected_at)} · {money(Number(o.total_amount))}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Section>
        )}
      </div>
    </>
  );
}
