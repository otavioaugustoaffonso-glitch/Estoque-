import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can, PO_STATUS_LABEL, type PoStatus } from "@/lib/domain";
import { daysBetween, decimal1, formatCnpj, int, leadDays, money, pct, shortDate, todayISO, when } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/section";
import { MetricStrip } from "@/components/app/metric-strip";
import { ConfirmButton } from "@/components/app/confirm-button";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { setSupplierActiveAction } from "@/app/actions/suppliers";

export const metadata: Metadata = { title: "Fornecedor" };

export default async function SupplierPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ criado?: string; salvo?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireContext();
  const supabase = await createClient();
  const { data: s } = await supabase.from("suppliers").select("*").eq("id", id).eq("company_id", ctx.company.id).maybeSingle();
  if (!s) notFound();
  const [{ data: perf }, { data: products }, { data: orders }] = await Promise.all([
    supabase.from("supplier_performance").select("*").eq("supplier_id", id).maybeSingle(),
    supabase.from("supplier_product_scores").select("product_id, unit_price, effective_lead_days, rank, min_order_qty, price_updated_at, product:products(name, internal_code, unit)").eq("supplier_id", id).order("rank"),
    supabase.from("purchase_orders").select("id, number, status, expected_at, sent_at, received_at, total_amount, created_at").eq("supplier_id", id).order("created_at", { ascending: false }).limit(50),
  ]);
  const today = todayISO();
  const real = perf?.avg_real_lead_days != null ? Number(perf.avg_real_lead_days) : null;

  return (
    <>
      {(sp.criado || sp.salvo) && (
        <div className="mb-4 rounded-md border border-border bg-normal-bg px-3 py-2 text-[13px] text-normal" role="status">
          {sp.criado ? "Fornecedor cadastrado. Vincule produtos registrando cotações na página de cada produto." : "Alterações salvas."}
        </div>
      )}
      <PageHeader
        back={{ href: "/fornecedores", label: "Fornecedores" }}
        title={s.name}
        meta={
          <>
            {!s.active && <Badge variant="neutral">Inativo</Badge>}
            <span className="num text-[12.5px] text-muted-foreground">
              {[s.cnpj && `CNPJ ${formatCnpj(s.cnpj)}`, s.contact_name, s.phone, s.email].filter(Boolean).join(" · ")}
            </span>
          </>
        }
        actions={
          can(ctx.role, "manageSuppliers") && (
            <>
              {ctx.company.plan.features.purchasing && s.active && can(ctx.role, "createPurchaseOrder") && (
                <Button asChild>
                  <Link href={`/compras/novo?fornecedor=${id}`}>Novo pedido</Link>
                </Button>
              )}
              <Button variant="outline" asChild>
                <Link href={`/fornecedores/${id}/editar`}>Editar</Link>
              </Button>
              <ConfirmButton
                action={setSupplierActiveAction.bind(null, id, !s.active)}
                title={s.active ? "Desativar fornecedor?" : "Reativar fornecedor?"}
                description={s.active ? "O fornecedor deixa de ser recomendado e não poderá receber novos pedidos. O histórico é mantido." : "O fornecedor volta a ser considerado nas recomendações."}
                confirmLabel={s.active ? "Desativar" : "Reativar"}
                destructive={s.active}
                variant="ghost"
                size="default"
              >
                {s.active ? "Desativar" : "Reativar"}
              </ConfirmButton>
            </>
          )
        }
      />

      <MetricStrip
        className="mb-6"
        metrics={[
          { label: "Prazo informado", value: s.declared_lead_time_days != null ? leadDays(Number(s.declared_lead_time_days)) : "—" },
          {
            label: "Prazo real médio",
            value: real !== null ? leadDays(real) : "—",
            hint: perf?.deliveries ? `${int(perf.deliveries)} entregas medidas` : "sem entregas",
            tone: real !== null && s.declared_lead_time_days != null && real > Number(s.declared_lead_time_days) * 1.15 ? "urgent" : "default",
          },
          { label: "Entregas no prazo", value: perf?.deliveries ? pct(Number(perf.on_time_deliveries) / Math.max(1, Number(perf.on_time_deliveries) + Number(perf.late_deliveries))) : "—", hint: perf?.late_deliveries ? `${int(perf.late_deliveries)} com atraso` : undefined },
          { label: "Atraso médio", value: perf?.avg_delay_days != null ? `${decimal1(Number(perf.avg_delay_days))} d` : "—", hint: "média de todas as entregas" },
          { label: "Pedidos abertos", value: int(perf?.open_orders ?? 0), tone: perf?.late_open_orders ? "critical" : "default", hint: perf?.late_open_orders ? `${perf.late_open_orders} já atrasados` : undefined },
          { label: "Total comprado", value: money(Number(perf?.purchased_amount ?? 0)), hint: "pedidos recebidos" },
        ]}
      />

      <div className="grid gap-6 xl:grid-cols-2">
        <Section title="Produtos fornecidos" description="Preço vigente e posição deste fornecedor no ranking de cada produto" flush>
          {(products ?? []).length === 0 ? (
            <p className="px-4 py-8 text-center text-[13px] text-muted-foreground">Nenhum produto vinculado. Registre cotações na página de cada produto.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Produto</TableHead>
                  <TableHead className="text-right">Preço</TableHead>
                  <TableHead className="text-right">Prazo</TableHead>
                  <TableHead className="text-right">Ranking</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(products ?? []).map((p) => {
                  const prod = p.product as unknown as { name: string; internal_code: string; unit: string };
                  return (
                    <TableRow key={p.product_id}>
                      <TableCell>
                        <Link href={`/produtos/${p.product_id}`} className="font-medium text-ink hover:underline">
                          {prod.name}
                        </Link>
                        <div className="text-[11.5px] text-muted-foreground">Preço de {when(p.price_updated_at)}</div>
                      </TableCell>
                      <TableCell className="num text-right">
                        {money(Number(p.unit_price))}
                        <span className="text-muted-foreground"> / {prod.unit}</span>
                      </TableCell>
                      <TableCell className="num text-right">{leadDays(Number(p.effective_lead_days))}</TableCell>
                      <TableCell className="text-right">{p.rank === 1 ? <Badge variant="brand">1º · recomendado</Badge> : <span className="num text-ink-2">{p.rank}º</span>}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Section>

        <Section title="Histórico de pedidos" description="Previsto × recebido em cada pedido" flush>
          {(orders ?? []).length === 0 ? (
            <p className="px-4 py-8 text-center text-[13px] text-muted-foreground">Nenhum pedido para este fornecedor.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Pedido</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead>Previsto</TableHead>
                  <TableHead>Recebido</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(orders ?? []).map((o) => {
                  const recDay = o.received_at ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(o.received_at)) : null;
                  const delay = recDay && o.expected_at ? daysBetween(o.expected_at, recDay) : o.expected_at && !recDay && o.status !== "canceled" ? daysBetween(o.expected_at, today) : null;
                  return (
                    <TableRow key={o.id}>
                      <TableCell>
                        <Link href={`/compras/${o.id}`} className="num font-medium text-ink hover:underline">
                          nº {o.number}
                        </Link>
                      </TableCell>
                      <TableCell className="text-ink-2">{PO_STATUS_LABEL[o.status as PoStatus]}</TableCell>
                      <TableCell className="num">{shortDate(o.expected_at)}</TableCell>
                      <TableCell className="num">
                        {recDay ? shortDate(recDay) : "—"}
                        {delay !== null && delay > 0 && <span className="ml-1.5 text-[12px] text-critical">+{delay} d</span>}
                      </TableCell>
                      <TableCell className="num text-right">{money(Number(o.total_amount))}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Section>
      </div>
      {s.notes && (
        <Section title="Observações" className="mt-6">
          <p className="text-[13px] whitespace-pre-wrap text-ink-2">{s.notes}</p>
        </Section>
      )}
    </>
  );
}
