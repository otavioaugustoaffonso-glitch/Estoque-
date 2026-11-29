import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { requireContext } from "@/lib/session";
import { getForecast } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/domain";
import { greeting, int, money, moneyCompact, qty, relativeDay, shortDate, todayISO, decimal1, pct } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { MetricStrip } from "@/components/app/metric-strip";
import { Section } from "@/components/app/section";
import { ReplenishmentTable } from "@/components/app/replenishment-table";
import { ColumnChart } from "@/components/app/charts";
import { RankBars } from "@/components/app/rank-bars";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Painel" };

function isoMinus(days: number) {
  const d = new Date(todayISO() + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ negado?: string; bemvindo?: string }> }) {
  const ctx = await requireContext();
  const sp = await searchParams;
  const supabase = await createClient();
  const companyId = ctx.company.id;
  const forecast = await getForecast(companyId);
  const features = ctx.company.plan.features;

  const [{ data: openOrders }, { data: daily }, { data: consumption }, { data: suppliers }, { data: idle }] = await Promise.all([
    supabase
      .from("purchase_orders")
      .select("id, number, status, expected_at, total_amount, supplier:suppliers(name)")
      .eq("company_id", companyId)
      .in("status", ["approved", "sent", "partially_received"])
      .order("expected_at", { ascending: true, nullsFirst: false })
      .limit(6),
    supabase.rpc("report_movement_daily", { p_company: companyId, p_from: isoMinus(29), p_to: todayISO() }),
    supabase.rpc("report_consumption", { p_company: companyId, p_from: isoMinus(29), p_to: todayISO() }).limit(6),
    supabase.from("supplier_performance").select("supplier_id, name, deliveries, reliability, avg_real_lead_days, late_open_orders").eq("company_id", companyId).gt("deliveries", 0).order("reliability", { ascending: false }).limit(5),
    supabase.rpc("report_idle_products", { p_company: companyId, p_days: 60 }),
  ]);

  const critical = forecast.filter((f) => f.status === "critical");
  const urgent = forecast.filter((f) => f.status === "urgent");
  const belowMin = forecast.filter((f) => f.min_stock > 0 && f.available < f.min_stock);
  const stockValue = forecast.reduce((s, f) => s + f.stock_value, 0);
  const queue = forecast.filter((f) => ["critical", "urgent", "attention"].includes(f.status));
  const budgetNow = [...critical, ...urgent].reduce((s, f) => s + f.recommended_qty * (f.suggested_unit_price ?? f.unit_cost), 0);
  const budget30 = queue.reduce((s, f) => s + f.recommended_qty * (f.suggested_unit_price ?? f.unit_cost), 0);
  const today = todayISO();
  const lateOrders = (openOrders ?? []).filter((o) => o.expected_at && o.expected_at < today).length;

  const firstName = ctx.profile.full_name.split(" ")[0];
  const noProducts = forecast.length === 0;

  return (
    <>
      {sp.negado && (
        <div className="mb-4 rounded-md border border-border bg-attention-bg px-3 py-2 text-[13px] text-attention" role="alert">
          Seu perfil não tem acesso à página solicitada.
        </div>
      )}
      <PageHeader
        title={`${greeting()}${firstName ? `, ${firstName}` : ""}`}
        description={
          noProducts ? (
            "Comece cadastrando seus produtos para o sistema acompanhar o estoque."
          ) : critical.length + urgent.length === 0 ? (
            "Nenhum produto precisa de compra imediata."
          ) : (
            <>
              {critical.length > 0 && (
                <>
                  <strong className="font-semibold text-critical">{int(critical.length)} {critical.length === 1 ? "produto pode" : "produtos podem"} acabar</strong>{" "}
                  antes da próxima entrega.{" "}
                </>
              )}
              {urgent.length > 0 && (
                <>
                  <strong className="font-semibold text-urgent">{int(urgent.length)}</strong> no ponto de reposição.{" "}
                </>
              )}
              {features.forecast && budgetNow > 0 && <>Reserve {money(budgetNow)} para as compras imediatas.</>}
            </>
          )
        }
        actions={
          <>
            {can(ctx.role, "manageCatalog") && (
              <Button variant="outline" asChild>
                <Link href="/produtos/novo">Novo produto</Link>
              </Button>
            )}
            <Button asChild>
              <Link href="/movimentacoes/nova">Registrar movimentação</Link>
            </Button>
          </>
        }
      />

      {sp.bemvindo && noProducts && (
        <Section className="mb-6" title="Primeiros passos">
          <ol className="grid gap-4 text-[13px] md:grid-cols-3">
            {[
              { n: 1, t: "Cadastre ou importe produtos", d: "Informe estoque mínimo, de segurança e o saldo atual.", href: "/produtos/importar", cta: "Importar planilha" },
              { n: 2, t: "Cadastre fornecedores", d: "Vincule preços e prazos de entrega a cada produto.", href: "/fornecedores/novo", cta: "Novo fornecedor" },
              { n: 3, t: "Registre as movimentações", d: "Com o histórico de consumo, a previsão passa a calcular o momento de comprar.", href: "/movimentacoes/nova", cta: "Registrar" },
            ].map((s) => (
              <li key={s.n} className="flex gap-3">
                <span className="num grid size-6 shrink-0 place-items-center rounded-full border border-border-strong text-[12px] font-semibold text-ink-2">{s.n}</span>
                <div>
                  <div className="font-medium text-ink">{s.t}</div>
                  <p className="mt-0.5 text-muted-foreground">{s.d}</p>
                  <Link href={s.href} className="mt-1.5 inline-block font-medium text-brand hover:underline">
                    {s.cta}
                  </Link>
                </div>
              </li>
            ))}
          </ol>
        </Section>
      )}

      <MetricStrip
        className="mb-6"
        metrics={[
          { label: "Produtos ativos", value: int(forecast.length), hint: `${int(belowMin.length)} abaixo do mínimo`, href: "/produtos" },
          { label: "Valor em estoque", value: moneyCompact(stockValue), hint: "a custo médio" },
          { label: "Risco de ruptura", value: int(critical.length), tone: critical.length ? "critical" : "default", hint: "acabam antes da entrega", href: "/alertas?nivel=critical" },
          { label: "Ponto de reposição", value: int(urgent.length), tone: urgent.length ? "urgent" : "default", hint: "comprar agora", href: "/alertas?nivel=urgent" },
          { label: "Pedidos em aberto", value: int(openOrders?.length ?? 0), tone: lateOrders ? "attention" : "default", hint: lateOrders ? `${lateOrders} com entrega atrasada` : "aguardando entrega", href: "/compras" },
          { label: "Compras próximas", value: features.forecast ? moneyCompact(budget30) : "—", hint: features.forecast ? "estimativa para repor a fila" : "disponível no plano Profissional" },
        ]}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Section
          title="Fila de reposição"
          description={queue.length ? `${int(queue.length)} produtos precisam de atenção, do mais urgente ao menos urgente` : undefined}
          flush
          actions={
            queue.length > 0 && (
              <>
                <Button variant="ghost" size="sm" asChild>
                  <Link href="/alertas">
                    Central de alertas <ArrowRight aria-hidden />
                  </Link>
                </Button>
                {features.purchasing && can(ctx.role, "createPurchaseOrder") && [...critical, ...urgent].length > 0 && (
                  <Button size="sm" asChild>
                    <Link href="/alertas">Gerar pedidos</Link>
                  </Button>
                )}
              </>
            )
          }
        >
          {noProducts ? (
            <EmptyState
              title="Nenhum produto cadastrado"
              description="Cadastre produtos para acompanhar o estoque e receber avisos de reposição."
              action={
                can(ctx.role, "manageCatalog") && (
                  <Button asChild>
                    <Link href="/produtos/novo">Cadastrar produto</Link>
                  </Button>
                )
              }
            />
          ) : queue.length === 0 ? (
            <EmptyState title="Estoque em ordem" description="Nenhum produto está próximo do ponto de reposição." />
          ) : (
            <ReplenishmentTable rows={queue.slice(0, 10)} compact showSupplier={features.supplier_compare} />
          )}
          {queue.length > 10 && (
            <div className="border-t border-border px-4 py-2.5 text-[12.5px]">
              <Link href="/alertas" className="font-medium text-brand hover:underline">
                Ver todos os {int(queue.length)} produtos
              </Link>
            </div>
          )}
        </Section>

        <div className="flex flex-col gap-6">
          <Section
            title="Entregas previstas"
            flush
            actions={
              <Button variant="ghost" size="xs" asChild>
                <Link href="/compras">Compras</Link>
              </Button>
            }
          >
            {(openOrders ?? []).length === 0 ? (
              <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">Nenhum pedido aguardando entrega.</p>
            ) : (
              <ul>
                {(openOrders ?? []).map((o) => {
                  const late = !!o.expected_at && o.expected_at < today;
                  const supplier = (o.supplier as unknown as { name: string } | null)?.name;
                  return (
                    <li key={o.id} className="border-b border-border last:border-0">
                      <Link href={`/compras/${o.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-surface-2/50">
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-medium text-ink">{supplier}</div>
                          <div className="num text-[12px] text-muted-foreground">Pedido nº {o.number} · {money(o.total_amount)}</div>
                        </div>
                        <div className="shrink-0 text-right">
                          {o.expected_at ? (
                            <>
                              <div className={`num text-[12.5px] font-medium ${late ? "text-critical" : "text-ink"}`}>{shortDate(o.expected_at)}</div>
                              <div className={`text-[11.5px] ${late ? "text-critical" : "text-muted-foreground"}`}>{late ? `atrasado ${relativeDay(o.expected_at).replace("há ", "")}` : relativeDay(o.expected_at)}</div>
                            </>
                          ) : (
                            <Badge variant="neutral">Sem previsão</Badge>
                          )}
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          <Section title="Fornecedores mais confiáveis" description="Entregas dentro do prazo, com base nos pedidos recebidos">
            {(suppliers ?? []).length === 0 ? (
              <p className="py-2 text-center text-[13px] text-muted-foreground">Aparecerão aqui após os primeiros recebimentos.</p>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {(suppliers ?? []).map((s) => (
                  <li key={s.supplier_id} className="flex items-center justify-between gap-3 text-[13px]">
                    <Link href={`/fornecedores/${s.supplier_id}`} className="truncate font-medium text-ink hover:underline">
                      {s.name}
                    </Link>
                    <span className="num shrink-0 text-ink-2">
                      {pct(Number(s.reliability))} · {decimal1(Number(s.avg_real_lead_days))} d
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <Section title="Movimentação nos últimos 30 dias" description="Quantidades que entraram e saíram do estoque">
          <ColumnChart
            tableLabel="Entradas e saídas por dia nos últimos 30 dias"
            data={(daily ?? []).map((d: { day: string; entries_qty: number; exits_qty: number }) => ({ day: d.day, entradas: Number(d.entries_qty), saidas: Number(d.exits_qty) }))}
            xKey="day"
            xFormat="date"
            tooltipLabelFormat="date"
            series={[
              { key: "entradas", label: "Entradas", format: "qty" },
              { key: "saidas", label: "Saídas", format: "qty" },
            ]}
          />
        </Section>
        <Section title="Maior consumo" description="Valor consumido em 30 dias">
          <RankBars
            format={money}
            items={(consumption ?? [])
              .filter((c: { consumed_value: number }) => Number(c.consumed_value) > 0)
              .map((c: { product_id: string; name: string; consumed: number; unit: string; consumed_value: number }) => ({
                id: c.product_id,
                label: c.name,
                sub: `${qty(Number(c.consumed))} ${c.unit}`,
                value: Number(c.consumed_value),
                href: `/produtos/${c.product_id}`,
              }))}
          />
        </Section>
        <Section
          title="Sem movimentação"
          description="Com saldo e sem saída há mais de 60 dias"
          actions={
            <Button variant="ghost" size="xs" asChild>
              <Link href="/relatorios/parados">Relatório</Link>
            </Button>
          }
        >
          {(idle ?? []).length === 0 ? (
            <p className="py-6 text-center text-[13px] text-muted-foreground">Nenhum produto parado.</p>
          ) : (
            <>
              <p className="num text-[22px] font-semibold tracking-[-0.02em] text-ink">{money((idle ?? []).reduce((s: number, i: { stock_value: number }) => s + Number(i.stock_value), 0))}</p>
              <p className="text-[12.5px] text-muted-foreground">parados em {int(idle?.length ?? 0)} {idle?.length === 1 ? "produto" : "produtos"}</p>
              <ul className="mt-3 flex flex-col gap-1.5">
                {(idle ?? []).slice(0, 4).map((i: { product_id: string; name: string; days_idle: number }) => (
                  <li key={i.product_id} className="flex justify-between gap-2 text-[13px]">
                    <Link href={`/produtos/${i.product_id}`} className="truncate text-ink hover:underline">
                      {i.name}
                    </Link>
                    <span className="num shrink-0 text-muted-foreground">{int(i.days_idle)} dias</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Section>
      </div>
    </>
  );
}
