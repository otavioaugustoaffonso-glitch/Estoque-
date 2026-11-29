import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireFeature } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can, PO_STATUS_LABEL, REQUEST_STATUS_LABEL, type PoStatus, type RequestStatus } from "@/lib/domain";
import { int, money, qty, relativeDay, shortDate, todayISO, when } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/section";
import { EmptyState } from "@/components/app/empty-state";
import { ConfirmButton } from "@/components/app/confirm-button";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { decideRequestAction } from "@/app/actions/purchasing";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Compras" };

const GROUPS: Record<string, { label: string; statuses: PoStatus[] }> = {
  abertos: { label: "Em andamento", statuses: ["pending_approval", "approved", "sent", "partially_received"] },
  aprovacao: { label: "Aguardando aprovação", statuses: ["pending_approval"] },
  recebidos: { label: "Recebidos", statuses: ["received"] },
  cancelados: { label: "Cancelados", statuses: ["canceled"] },
};

const STATUS_VARIANT: Record<PoStatus, "neutral" | "info" | "brand" | "attention" | "normal" | "critical" | "urgent"> = {
  draft: "neutral",
  pending_approval: "attention",
  approved: "brand",
  sent: "info",
  partially_received: "urgent",
  received: "normal",
  canceled: "neutral",
};

export default async function PurchasesPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const ctx = await requireFeature("purchasing");
  const sp = await searchParams;
  const tab = sp.aba === "solicitacoes" ? "solicitacoes" : sp.aba && sp.aba in GROUPS ? sp.aba : "abertos";
  const supabase = await createClient();
  const today = todayISO();

  const [{ data: orders }, { data: requests }, { count: pendingApproval }] = await Promise.all([
    tab !== "solicitacoes"
      ? supabase
          .from("purchase_orders")
          .select("id, number, status, expected_at, total_amount, created_at, source, supplier:suppliers(name), items:purchase_order_items(count)")
          .eq("company_id", ctx.company.id)
          .in("status", GROUPS[tab].statuses)
          .order("created_at", { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] as never[] }),
    supabase
      .from("purchase_requests")
      .select("id, quantity, needed_by, reason, status, source, created_at, requested_by, product:products(id, name, unit, internal_code)")
      .eq("company_id", ctx.company.id)
      .in("status", ["pending", "approved"])
      .order("created_at", { ascending: false }),
    supabase.from("purchase_orders").select("id", { count: "exact", head: true }).eq("company_id", ctx.company.id).eq("status", "pending_approval"),
  ]);
  const reqIds = [...new Set((requests ?? []).map((r) => r.requested_by).filter(Boolean))];
  const { data: people } = reqIds.length ? await supabase.from("profiles").select("id, full_name, email").in("id", reqIds) : { data: [] };
  const who = Object.fromEntries((people ?? []).map((p) => [p.id, p.full_name || p.email]));
  const tabs = [
    ...Object.entries(GROUPS).map(([k, g]) => ({ k, label: g.label, n: k === "aprovacao" ? pendingApproval ?? 0 : undefined })),
    { k: "solicitacoes", label: "Solicitações", n: requests?.length ?? 0 },
  ];

  return (
    <>
      <PageHeader
        title="Compras"
        description="Pedidos de compra, aprovações, entregas e solicitações da equipe."
        actions={
          can(ctx.role, "createPurchaseOrder") && (
            <>
              <Button variant="outline" asChild>
                <Link href="/alertas">Comprar pelas recomendações</Link>
              </Button>
              <Button asChild>
                <Link href="/compras/novo">
                  <Plus aria-hidden /> Novo pedido
                </Link>
              </Button>
            </>
          )
        }
      />
      <nav className="mb-4 flex gap-1 overflow-x-auto border-b border-border" aria-label="Seções de compras">
        {tabs.map((t) => (
          <Link
            key={t.k}
            href={`/compras?aba=${t.k}`}
            aria-current={tab === t.k ? "page" : undefined}
            className={cn("-mb-px border-b-2 px-3 pb-2.5 text-[13px] font-medium whitespace-nowrap", tab === t.k ? "border-brand text-ink" : "border-transparent text-muted-foreground hover:text-ink")}
          >
            {t.label}
            {!!t.n && <span className="num ml-1.5 rounded-sm bg-surface-2 px-1.5 text-[11px] text-ink-2">{t.n}</span>}
          </Link>
        ))}
      </nav>

      {tab === "solicitacoes" ? (
        <Section flush>
          {(requests ?? []).length === 0 ? (
            <EmptyState title="Nenhuma solicitação em aberto" description="Qualquer usuário pode solicitar compras pela página do produto." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Produto</TableHead>
                  <TableHead className="text-right">Quantidade</TableHead>
                  <TableHead>Necessário até</TableHead>
                  <TableHead>Solicitado por</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {(requests ?? []).map((r) => {
                  const p = r.product as unknown as { id: string; name: string; unit: string; internal_code: string };
                  return (
                    <TableRow key={r.id}>
                      <TableCell>
                        <Link href={`/produtos/${p.id}`} className="font-medium text-ink hover:underline">
                          {p.name}
                        </Link>
                        {r.reason && <div className="max-w-[280px] truncate text-[11.5px] text-muted-foreground">{r.reason}</div>}
                      </TableCell>
                      <TableCell className="num text-right">
                        {qty(Number(r.quantity))} {p.unit}
                      </TableCell>
                      <TableCell className="num">{r.needed_by ? `${shortDate(r.needed_by)} (${relativeDay(r.needed_by)})` : "—"}</TableCell>
                      <TableCell className="text-ink-2">
                        {(r.requested_by && who[r.requested_by]) || "—"}
                        <div className="text-[11.5px] text-muted-foreground">{when(r.created_at)}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={r.status === "approved" ? "brand" : "attention"}>{REQUEST_STATUS_LABEL[r.status as RequestStatus]}</Badge>
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {can(ctx.role, "decideRequest") && r.status === "pending" && (
                          <span className="inline-flex gap-1.5">
                            <ConfirmButton action={decideRequestAction.bind(null, r.id, false)} title="Recusar solicitação?" description="A solicitação será encerrada como recusada." confirmLabel="Recusar" destructive variant="ghost" size="xs">
                              Recusar
                            </ConfirmButton>
                            <ConfirmButton action={decideRequestAction.bind(null, r.id, true)} title="Aprovar solicitação?" description="Depois de aprovada, inclua-a em um pedido de compra." confirmLabel="Aprovar" variant="outline" size="xs">
                              Aprovar
                            </ConfirmButton>
                          </span>
                        )}
                        {can(ctx.role, "createPurchaseOrder") && (
                          <Button size="xs" className="ml-1.5" asChild>
                            <Link href={`/compras/novo?solicitacao=${r.id}`}>Criar pedido</Link>
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Section>
      ) : (
        <Section flush>
          {(orders ?? []).length === 0 ? (
            <EmptyState title="Nenhum pedido nesta situação" description="Crie pedidos manualmente ou a partir das recomendações de reposição." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Pedido</TableHead>
                  <TableHead>Fornecedor</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead>Entrega prevista</TableHead>
                  <TableHead className="text-right">Itens</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(orders ?? []).map((o) => {
                  const late = o.expected_at && o.expected_at < today && ["sent", "partially_received", "approved"].includes(o.status);
                  return (
                    <TableRow key={o.id}>
                      <TableCell>
                        <Link href={`/compras/${o.id}`} className="num font-medium text-ink hover:underline">
                          nº {o.number}
                        </Link>
                        <div className="text-[11.5px] text-muted-foreground">
                          {when(o.created_at)}
                          {o.source === "recommendation" && " · recomendação"}
                        </div>
                      </TableCell>
                      <TableCell className="text-ink-2">{(o.supplier as unknown as { name: string })?.name}</TableCell>
                      <TableCell>
                        <Badge variant={STATUS_VARIANT[o.status as PoStatus]}>{PO_STATUS_LABEL[o.status as PoStatus]}</Badge>
                      </TableCell>
                      <TableCell className={`num ${late ? "font-medium text-critical" : ""}`}>
                        {o.expected_at ? shortDate(o.expected_at) : "—"}
                        {late && <span className="ml-1 text-[11.5px]">atrasado</span>}
                      </TableCell>
                      <TableCell className="num text-right">{int((o.items as unknown as { count: number }[])?.[0]?.count ?? 0)}</TableCell>
                      <TableCell className="num text-right font-medium">{money(Number(o.total_amount))}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Section>
      )}
    </>
  );
}
