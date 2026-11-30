import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can, MOVEMENT_LABEL, normalizeForecast, PO_STATUS_LABEL, type MovementType, type PoStatus } from "@/lib/domain";
import { days, leadDays, decimal1, fullDate, money, pct, qty, relativeDay, shortDate, todayISO, when } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/section";
import { StatusBadge } from "@/components/app/status-badge";
import { CoverageBar } from "@/components/app/coverage-bar";
import { ConfirmButton } from "@/components/app/confirm-button";
import { ColumnChart } from "@/components/app/charts";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { archiveProductAction, reactivateProductAction, unlinkSupplierAction } from "@/app/actions/products";
import { QuoteDialog } from "./quote-dialog";
import { RequestPurchaseDialog } from "./request-dialog";

export const metadata: Metadata = { title: "Produto" };

const LEAD_SOURCE = { produto: "definido no produto", fornecedor: "do fornecedor recomendado", padrao_empresa: "padrão da empresa" } as const;
const CONSUMPTION_SOURCE = { historico: "calculado pelo histórico", manual: "informado manualmente", manual_inicial: "informado (histórico ainda curto)" } as const;

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div>
      <dt className="text-label">{label}</dt>
      <dd className="num mt-1 text-[15px] font-semibold text-ink">{value}</dd>
      {sub && <dd className="text-[12px] text-muted-foreground">{sub}</dd>}
    </div>
  );
}

export default async function ProductPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ criado?: string; salvo?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireContext();
  const supabase = await createClient();
  const cid = ctx.company.id;

  const [{ data: product }, { data: fc }, { data: weights }] = await Promise.all([
    supabase.from("products").select("*, category:categories(name)").eq("id", id).eq("company_id", cid).maybeSingle(),
    supabase.from("product_forecast").select("*").eq("product_id", id).maybeSingle(),
    supabase.from("companies").select("weight_price, weight_lead_time, weight_reliability").eq("id", cid).single(),
  ]);
  if (!product || !fc) notFound();
  const wSum = Number(weights?.weight_price ?? 0.4) + Number(weights?.weight_lead_time ?? 0.3) + Number(weights?.weight_reliability ?? 0.3) || 1;
  const wPct = (v: unknown) => `${Math.round((Number(v) / wSum) * 100)}%`;
  const f = normalizeForecast(fc);

  const today = todayISO();
  const since = new Date(Date.parse(today + "T00:00:00-03:00") - 89 * 86400000).toISOString();
  const [{ data: levels }, { data: scores }, { data: movements }, { data: history90 }, { data: orders }, { data: suppliers }] = await Promise.all([
    supabase.from("stock_levels").select("quantity, reserved, warehouse:warehouses(name, code)").eq("product_id", id),
    supabase.from("supplier_product_scores").select("*").eq("product_id", id).order("rank"),
    supabase.from("stock_movements").select("id, type, quantity, balance_after, reason, created_at, created_by, warehouse:warehouses(name)").eq("product_id", id).order("created_at", { ascending: false }).limit(30),
    supabase.from("stock_movements").select("quantity, created_at").eq("product_id", id).gte("created_at", since).order("created_at"),
    supabase
      .from("purchase_order_items")
      .select("quantity, received_quantity, unit_price, order:purchase_orders!inner(id, number, status, expected_at, supplier:suppliers(name))")
      .eq("product_id", id)
      .in("order.status", ["pending_approval", "approved", "sent", "partially_received"]),
    supabase.from("suppliers").select("id, name").eq("company_id", cid).eq("active", true).order("name"),
  ]);

  const userIds = [...new Set((movements ?? []).map((m) => m.created_by).filter(Boolean))];
  const { data: people } = userIds.length ? await supabase.from("profiles").select("id, full_name, email").in("id", userIds) : { data: [] };
  const personName = Object.fromEntries((people ?? []).map((p) => [p.id, p.full_name || p.email]));

  // Evolução do saldo: reconstrói o saldo diário dos últimos 90 dias.
  const totalNow = f.on_hand;
  const deltaByDay = new Map<string, number>();
  for (const m of history90 ?? []) {
    const d = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(m.created_at));
    deltaByDay.set(d, (deltaByDay.get(d) ?? 0) + Number(m.quantity));
  }
  const series: { day: string; saldo: number }[] = [];
  let bal = totalNow;
  for (let i = 0; i < 90; i++) {
    const d = new Date(Date.parse(today + "T12:00:00Z") - i * 86400000).toISOString().slice(0, 10);
    series.push({ day: d, saldo: Math.max(0, Math.round(bal * 1000) / 1000) });
    bal -= deltaByDay.get(d) ?? 0;
  }
  series.reverse();

  const best = scores?.[0];
  const estCost = f.recommended_qty * (f.suggested_unit_price ?? f.unit_cost);
  const category = (product.category as { name: string } | null)?.name;
  const linkedIds = new Set((scores ?? []).map((s) => s.supplier_id));
  const forecastEnabled = ctx.company.plan.features.forecast;

  return (
    <>
      {(sp.criado || sp.salvo) && (
        <div className="mb-4 rounded-md border border-border bg-normal-bg px-3 py-2 text-[13px] text-normal" role="status">
          {sp.criado ? "Produto cadastrado." : "Alterações salvas."}
        </div>
      )}
      <PageHeader
        back={{ href: "/produtos", label: "Produtos" }}
        title={product.name}
        meta={
          <>
            <StatusBadge status={f.status} withHint />
            <span className="num text-[12.5px] text-muted-foreground">
              {product.internal_code}
              {product.sku && ` · SKU ${product.sku}`}
              {product.barcode && ` · EAN ${product.barcode}`}
              {category && ` · ${category}`}
              {product.location && ` · ${product.location}`}
            </span>
          </>
        }
        actions={
          <>
            {product.active && (
              <Button asChild>
                <Link href={`/movimentacoes/nova?produto=${id}`}>Registrar movimentação</Link>
              </Button>
            )}
            {product.active && can(ctx.role, "requestPurchase") && <RequestPurchaseDialog productId={id} unit={product.unit} suggested={f.recommended_qty} />}
            {can(ctx.role, "manageCatalog") && (
              <Button variant="outline" asChild>
                <Link href={`/produtos/${id}/editar`}>Editar</Link>
              </Button>
            )}
            {can(ctx.role, "manageCatalog") &&
              (product.active ? (
                <ConfirmButton
                  action={archiveProductAction.bind(null, id)}
                  title="Excluir ou arquivar produto?"
                  description="Se o produto foi cadastrado por engano (só tem o saldo inicial e nunca entrou em compras), ele é excluído e o código fica livre. Se já tem movimentações, é arquivado: sai das listas e alertas, e o histórico é mantido."
                  confirmLabel="Confirmar"
                  destructive
                  variant="ghost"
                  size="default"
                >
                  Excluir
                </ConfirmButton>
              ) : (
                <ConfirmButton action={reactivateProductAction.bind(null, id)} title="Reativar produto?" description="O produto volta a aparecer nas listas, alertas e previsões." confirmLabel="Reativar" size="default">
                  Reativar
                </ConfirmButton>
              ))}
          </>
        }
      />

      {/* Previsão: resposta direta às perguntas "quando" e "quanto" comprar */}
      <section className="mb-6 overflow-hidden rounded-lg border border-border bg-surface shadow-xs">
        <div className="grid gap-px bg-border lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="bg-surface p-5">
            <p className="text-label">Previsão de reposição</p>
            {f.daily_consumption <= 0 ? (
              <p className="mt-2 text-[17px] font-semibold text-ink">Sem consumo registrado no período analisado.</p>
            ) : (
              <p className="mt-2 text-[17px] leading-snug font-semibold tracking-[-0.01em] text-ink">
                {f.available <= 0 ? (
                  <span className="text-critical">Sem saldo disponível.</span>
                ) : (
                  <>
                    O saldo dura cerca de <span className="num">{days(f.days_until_stockout)}</span>
                    {f.stockout_date && <span className="font-normal text-muted-foreground"> (até {shortDate(f.stockout_date)})</span>}.
                  </>
                )}{" "}
                {f.recommended_qty > 0 && forecastEnabled ? (
                  <>
                    Compre <span className="num">{qty(f.recommended_qty)} {f.unit}</span>
                    {f.order_by_date && <> até {f.order_by_date <= today ? "hoje" : shortDate(f.order_by_date)}</>}
                    {f.suggested_supplier_name && <> de {f.suggested_supplier_name}</>}.
                  </>
                ) : f.on_order > 0 ? (
                  <span className="font-normal text-ink-2">Há {qty(f.on_order)} {f.unit} a caminho.</span>
                ) : null}
              </p>
            )}
            <div className="mt-4">
              <CoverageBar daysLeft={f.days_until_stockout} leadTime={f.lead_time_days} status={f.status} className="[&>div:first-child]:w-full [&>div:first-child]:max-w-md" />
              <p className="mt-1.5 text-[12px] text-muted-foreground">
                Barra: dias de cobertura do saldo disponível. Marca: prazo de reposição ({leadDays(f.lead_time_days)}).
              </p>
            </div>
            {f.recommended_qty > 0 && forecastEnabled && (
              <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
                <Stat label="Quantidade sugerida" value={`${qty(f.recommended_qty)} ${f.unit}`} sub={`alvo ${qty(Math.ceil(f.target_stock))} ${f.unit}`} />
                <Stat label="Custo estimado" value={money(estCost)} sub={f.suggested_unit_price ? `${money(f.suggested_unit_price)} / ${f.unit}` : "pelo custo médio"} />
                <Stat label="Comprar até" value={f.order_by_date ? fullDate(f.order_by_date) : "—"} sub={f.order_by_date ? relativeDay(f.order_by_date) : undefined} />
              </dl>
            )}
          </div>
          <div className="bg-surface p-5">
            <p className="text-label">Como o cálculo foi feito</p>
            <dl className="mt-3 divide-y divide-border text-[13px]">
              {[
                ["Disponível", `${qty(f.available)} ${f.unit}`, `${qty(f.on_hand)} em estoque − ${qty(f.reserved)} reservados`],
                ["A caminho", `${qty(f.on_order)} ${f.unit}`, f.next_expected_at ? `próxima entrega ${shortDate(f.next_expected_at)}` : "nenhum pedido em aberto"],
                ["Consumo médio diário", `${decimal1(f.daily_consumption)} ${f.unit}`, `${CONSUMPTION_SOURCE[f.consumption_source]} · ${qty(f.consumed_in_window)} em ${Math.round(f.days_considered)} dias`],
                ["Prazo de reposição", leadDays(f.lead_time_days), LEAD_SOURCE[f.lead_time_source]],
                ["Estoque de segurança", `${qty(f.safety_stock)} ${f.unit}`, undefined],
                ["Ponto de reposição", `${qty(Math.round(f.reorder_point * 10) / 10)} ${f.unit}`, `${decimal1(f.daily_consumption)} × ${decimal1(f.lead_time_days)} dias + ${qty(f.safety_stock)}`],
                ["Posição de estoque", `${qty(f.stock_position)} ${f.unit}`, "disponível + a caminho"],
              ].map(([label, value, hint]) => (
                <div key={label} className="flex items-baseline justify-between gap-4 py-2">
                  <dt className="text-ink-2">
                    {label}
                    {hint && <span className="block text-[11.5px] text-muted-foreground">{hint}</span>}
                  </dt>
                  <dd className="num shrink-0 font-medium text-ink">{value}</dd>
                </div>
              ))}
            </dl>
            {f.requested_qty > 0 && (
              <p className="mt-3 text-[12.5px] text-info">Já existem solicitações de compra em aberto para {qty(f.requested_qty)} {f.unit}.</p>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Section title="Evolução do estoque" description="Saldo total ao fim de cada dia, últimos 90 dias">
            <ColumnChart data={series} xKey="day" xFormat="date" tooltipLabelFormat="date" series={[{ key: "saldo", label: "Saldo", format: "qty" }]} tableLabel={`Saldo diário de ${product.name}`} height={180} />
          </Section>

        </div>

        <div className="flex flex-col gap-6">
          <Section title="Saldo por depósito" flush>
            <ul>
              {(levels ?? []).length === 0 && <li className="px-4 py-6 text-center text-[13px] text-muted-foreground">Sem saldo registrado.</li>}
              {(levels ?? []).map((l, i) => {
                const w = l.warehouse as unknown as { name: string; code: string };
                return (
                  <li key={i} className="flex items-center justify-between border-b border-border px-4 py-2.5 text-[13px] last:border-0">
                    <span className="text-ink">{w.name}</span>
                    <span className="num text-ink-2">
                      {qty(Number(l.quantity))} {product.unit}
                      {Number(l.reserved) > 0 && <span className="text-muted-foreground"> · {qty(Number(l.reserved))} reservados</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Section>

          <Section title="Compras em andamento" flush>
            {(orders ?? []).length === 0 ? (
              <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">Nenhum pedido em aberto.</p>
            ) : (
              <ul>
                {(orders ?? []).map((o) => {
                  const order = o.order as unknown as { id: string; number: number; status: PoStatus; expected_at: string | null; supplier: { name: string } };
                  return (
                    <li key={order.id} className="border-b border-border last:border-0">
                      <Link href={`/compras/${order.id}`} className="block px-4 py-2.5 hover:bg-surface-2/50">
                        <div className="flex justify-between gap-2 text-[13px]">
                          <span className="font-medium text-ink">Pedido nº {order.number}</span>
                          <span className="num text-ink-2">
                            {qty(Number(o.quantity) - Number(o.received_quantity))} {product.unit}
                          </span>
                        </div>
                        <div className="text-[12px] text-muted-foreground">
                          {order.supplier?.name} · {PO_STATUS_LABEL[order.status]}
                          {order.expected_at && ` · previsto ${shortDate(order.expected_at)}`}
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          <Section title="Parâmetros">
            <dl className="grid grid-cols-2 gap-4">
              <Stat label="Mínimo" value={`${qty(Number(product.min_stock))} ${product.unit}`} />
              <Stat label="Máximo" value={product.max_stock != null ? `${qty(Number(product.max_stock))} ${product.unit}` : "—"} />
              <Stat label="Custo médio" value={money(Number(product.unit_cost))} />
              <Stat label="Valor em estoque" value={money(f.stock_value)} />
            </dl>
            {product.description && <p className="mt-4 border-t border-border pt-3 text-[13px] text-ink-2">{product.description}</p>}
          </Section>
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-6">
          <Section
            title="Fornecedores"
            description={forecastEnabled ? "Ordenados pela melhor combinação de preço, prazo e confiabilidade" : "Preços e prazos por fornecedor"}
            flush
            actions={can(ctx.role, "manageSuppliers") && <QuoteDialog productId={id} suppliers={suppliers ?? []} linked={[...linkedIds]} />}
          >
            {(scores ?? []).length === 0 ? (
              <p className="px-4 py-8 text-center text-[13px] text-muted-foreground">Nenhum fornecedor vinculado. Registre uma cotação para vincular.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Fornecedor</TableHead>
                    <TableHead className="text-right">Preço</TableHead>
                    <TableHead className="text-right">Prazo informado</TableHead>
                    <TableHead className="text-right">Prazo real</TableHead>
                    <TableHead className="text-right">No prazo</TableHead>
                    {ctx.company.plan.features.supplier_compare && <TableHead className="text-right">Pontuação</TableHead>}
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(scores ?? []).map((s) => (
                    <TableRow key={s.supplier_id}>
                      <TableCell>
                        <Link href={`/fornecedores/${s.supplier_id}`} className="font-medium text-ink hover:underline">
                          {s.supplier_name}
                        </Link>
                        {s.rank === 1 && ctx.company.plan.features.supplier_compare && (
                          <Badge variant="brand" className="ml-2">
                            Recomendado
                          </Badge>
                        )}
                        <div className="text-[11.5px] text-muted-foreground">Preço atualizado {when(s.price_updated_at)}</div>
                      </TableCell>
                      <TableCell className="num text-right">{money(Number(s.unit_price))}</TableCell>
                      <TableCell className="num text-right text-ink-2">{s.declared_lead_days != null ? leadDays(Number(s.declared_lead_days)) : "—"}</TableCell>
                      <TableCell className="num text-right">{s.avg_real_lead_days != null ? `${decimal1(Number(s.avg_real_lead_days))} dias` : <span className="text-muted-foreground">sem entregas</span>}</TableCell>
                      <TableCell className="num text-right">{s.deliveries > 0 ? pct(Number(s.reliability)) : <span className="text-muted-foreground">—</span>}</TableCell>
                      {ctx.company.plan.features.supplier_compare && <TableCell className="num text-right font-medium">{Math.round(Number(s.score) * 100)}</TableCell>}
                      <TableCell className="text-right">
                        {can(ctx.role, "manageSuppliers") && (
                          <ConfirmButton
                            action={unlinkSupplierAction.bind(null, id, s.supplier_id)}
                            title="Desvincular fornecedor?"
                            description={`${s.supplier_name} deixará de ser considerado nas recomendações deste produto. O histórico de pedidos é mantido.`}
                            confirmLabel="Desvincular"
                            destructive
                            variant="ghost"
                            size="xs"
                          >
                            Remover
                          </ConfirmButton>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            {best && ctx.company.plan.features.supplier_compare && (scores ?? []).length > 1 && (
              <p className="border-t border-border px-4 py-2.5 text-[12px] text-muted-foreground">
                Pontuação = preço {wPct(weights?.weight_price)} · prazo {wPct(weights?.weight_lead_time)} · confiabilidade {wPct(weights?.weight_reliability)} (pesos ajustáveis em Configurações). Fornecedores sem histórico partem de 70% de confiabilidade.
              </p>
            )}
          </Section>

          <Section
            title="Histórico de movimentações"
            flush
            actions={
              <Button variant="ghost" size="xs" asChild>
                <Link href={`/movimentacoes?produto=${id}`}>Ver todas</Link>
              </Button>
            }
          >
            {(movements ?? []).length === 0 ? (
              <p className="px-4 py-8 text-center text-[13px] text-muted-foreground">Nenhuma movimentação registrada.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Data</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead className="text-right">Quantidade</TableHead>
                    <TableHead className="text-right">Saldo</TableHead>
                    <TableHead>Responsável</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(movements ?? []).map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="num whitespace-nowrap text-ink-2">{when(m.created_at)}</TableCell>
                      <TableCell>
                        {MOVEMENT_LABEL[m.type as MovementType]}
                        {m.reason && <div className="max-w-[260px] truncate text-[11.5px] text-muted-foreground">{m.reason}</div>}
                      </TableCell>
                      <TableCell className={`num text-right font-medium ${Number(m.quantity) < 0 ? "text-ink" : "text-normal"}`}>
                        {Number(m.quantity) > 0 ? "+" : ""}
                        {qty(Number(m.quantity))}
                      </TableCell>
                      <TableCell className="num text-right text-ink-2">{qty(Number(m.balance_after))}</TableCell>
                      <TableCell className="text-ink-2">{(m.created_by && personName[m.created_by]) || "Sistema"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Section>
      </div>
    </>
  );
}
