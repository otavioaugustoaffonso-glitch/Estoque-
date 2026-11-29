import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireFeature } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can, PO_STATUS_LABEL, type PoStatus } from "@/lib/domain";
import { daysBetween, fullDate, money, qty, todayISO, when } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/section";
import { ConfirmButton } from "@/components/app/confirm-button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { approveOrderAction } from "@/app/actions/purchasing";
import { CancelDialog, ReceiveDialog, SendDialog } from "./order-actions";

export const metadata: Metadata = { title: "Pedido de compra" };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireFeature("purchasing");
  const supabase = await createClient();
  const { data: o } = await supabase
    .from("purchase_orders")
    .select("*, supplier:suppliers(id, name, email, phone, contact_name), warehouse:warehouses(name)")
    .eq("id", id)
    .eq("company_id", ctx.company.id)
    .maybeSingle();
  if (!o) notFound();
  const [{ data: items }, { data: receipts }] = await Promise.all([
    supabase.from("purchase_order_items").select("id, quantity, received_quantity, unit_price, product:products(id, name, internal_code, unit)").eq("order_id", id),
    supabase.from("purchase_receipts").select("id, received_at, notes, received_by, items:purchase_receipt_items(quantity, item_id)").eq("order_id", id).order("received_at"),
  ]);
  const userIds = [o.created_by, o.approved_by, ...(receipts ?? []).map((r) => r.received_by)].filter(Boolean) as string[];
  const { data: people } = userIds.length ? await supabase.from("profiles").select("id, full_name, email").in("id", [...new Set(userIds)]) : { data: [] };
  const who = (uid: string | null) => (uid ? (people ?? []).find((p) => p.id === uid)?.full_name || "Usuário" : "—");
  const status = o.status as PoStatus;
  const supplier = o.supplier as { id: string; name: string; email: string | null; phone: string | null; contact_name: string | null };
  const today = todayISO();
  const late = o.expected_at && o.expected_at < today && ["sent", "partially_received", "approved"].includes(status);
  const itemName = Object.fromEntries((items ?? []).map((i) => [i.id, (i.product as unknown as { name: string }).name]));
  const pendingItems = (items ?? []).filter((i) => Number(i.received_quantity) < Number(i.quantity));

  const timeline = [
    { label: "Criado", at: o.created_at, by: who(o.created_by) },
    o.approved_at && { label: "Aprovado", at: o.approved_at, by: who(o.approved_by) },
    o.sent_at && { label: "Enviado ao fornecedor", at: o.sent_at },
    ...(receipts ?? []).map((r) => ({ label: "Recebimento", at: r.received_at, by: who(r.received_by), note: r.notes })),
    o.canceled_at && { label: "Cancelado", at: o.canceled_at, note: o.cancel_reason },
  ].filter(Boolean) as { label: string; at: string; by?: string; note?: string | null }[];

  return (
    <>
      <PageHeader
        back={{ href: "/compras", label: "Compras" }}
        title={`Pedido nº ${o.number}`}
        meta={
          <>
            <Badge variant={status === "received" ? "normal" : status === "canceled" ? "neutral" : status === "pending_approval" ? "attention" : "info"}>{PO_STATUS_LABEL[status]}</Badge>
            {late && <Badge variant="critical">Entrega atrasada {daysBetween(o.expected_at!, today)} dias</Badge>}
            <span className="text-[12.5px] text-muted-foreground">
              <Link href={`/fornecedores/${supplier.id}`} className="font-medium text-ink-2 hover:underline">
                {supplier.name}
              </Link>{" "}
              · entrega em {(o.warehouse as { name: string }).name}
            </span>
          </>
        }
        actions={
          <>
            {status === "pending_approval" && can(ctx.role, "approvePurchaseOrder") && (
              <ConfirmButton action={approveOrderAction.bind(null, id)} title="Aprovar pedido?" description={`Total de ${money(Number(o.total_amount))} com ${supplier.name}.`} confirmLabel="Aprovar" variant="default" size="default">
                Aprovar
              </ConfirmButton>
            )}
            {status === "approved" && can(ctx.role, "createPurchaseOrder") && <SendDialog orderId={id} />}
            {["approved", "sent", "partially_received"].includes(status) && can(ctx.role, "receive") && (
              <ReceiveDialog
                orderId={id}
                items={pendingItems.map((i) => {
                  const p = i.product as unknown as { name: string; unit: string };
                  return { id: i.id, name: p.name, unit: p.unit, pending: Number(i.quantity) - Number(i.received_quantity) };
                })}
              />
            )}
            {["draft", "pending_approval", "approved", "sent"].includes(status) && can(ctx.role, "cancelPurchaseOrder") && <CancelDialog orderId={id} />}
            <a href={`/compras/${id}/imprimir`} target="_blank" className="inline-flex h-9 items-center rounded-md px-3 text-[13px] font-medium text-ink-2 hover:bg-surface-2">
              Imprimir / PDF
            </a>
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Section title="Itens" flush>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Produto</TableHead>
                <TableHead className="text-right">Pedido</TableHead>
                <TableHead className="text-right">Recebido</TableHead>
                <TableHead className="text-right">Preço unit.</TableHead>
                <TableHead className="text-right">Subtotal</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(items ?? []).map((i) => {
                const p = i.product as unknown as { id: string; name: string; internal_code: string; unit: string };
                const done = Number(i.received_quantity) >= Number(i.quantity);
                return (
                  <TableRow key={i.id}>
                    <TableCell>
                      <Link href={`/produtos/${p.id}`} className="font-medium text-ink hover:underline">
                        {p.name}
                      </Link>
                      <div className="num text-[11.5px] text-muted-foreground">{p.internal_code}</div>
                    </TableCell>
                    <TableCell className="num text-right">
                      {qty(Number(i.quantity))} {p.unit}
                    </TableCell>
                    <TableCell className={`num text-right ${done ? "text-normal" : Number(i.received_quantity) > 0 ? "text-urgent" : "text-muted-foreground"}`}>{qty(Number(i.received_quantity))}</TableCell>
                    <TableCell className="num text-right">{money(Number(i.unit_price))}</TableCell>
                    <TableCell className="num text-right">{money(Number(i.quantity) * Number(i.unit_price))}</TableCell>
                  </TableRow>
                );
              })}
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={4} className="text-right font-medium text-ink-2">
                  Total
                </TableCell>
                <TableCell className="num text-right text-[15px] font-semibold">{money(Number(o.total_amount))}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
          {o.notes && <p className="border-t border-border px-4 py-3 text-[13px] text-ink-2">{o.notes}</p>}
        </Section>

        <div className="flex flex-col gap-6">
          <Section title="Entrega">
            <dl className="grid gap-3 text-[13px]">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Previsão</dt>
                <dd className={`num font-medium ${late ? "text-critical" : "text-ink"}`}>{o.expected_at ? fullDate(o.expected_at) : "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Recebido em</dt>
                <dd className="num font-medium text-ink">{o.received_at ? when(o.received_at) : "—"}</dd>
              </div>
              {o.sent_at && o.received_at && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Prazo real</dt>
                  <dd className="num font-medium text-ink">{Math.round(((Date.parse(o.received_at) - Date.parse(o.sent_at)) / 86400000) * 10) / 10} dias</dd>
                </div>
              )}
              {supplier.contact_name || supplier.phone || supplier.email ? (
                <div className="border-t border-border pt-3 text-ink-2">
                  {[supplier.contact_name, supplier.phone, supplier.email].filter(Boolean).join(" · ")}
                </div>
              ) : null}
            </dl>
          </Section>
          <Section title="Histórico">
            <ol className="relative flex flex-col gap-4 border-l border-border pl-4">
              {timeline.map((t, i) => (
                <li key={i} className="relative">
                  <span className="absolute top-1.5 -left-[21px] size-2 rounded-full bg-border-strong ring-4 ring-surface" aria-hidden />
                  <div className="text-[13px] font-medium text-ink">{t.label}</div>
                  <div className="num text-[12px] text-muted-foreground">
                    {when(t.at)}
                    {t.by && ` · ${t.by}`}
                  </div>
                  {t.note && <div className="mt-0.5 text-[12px] text-ink-2">{t.note}</div>}
                </li>
              ))}
            </ol>
            {(receipts ?? []).length > 0 && (
              <div className="mt-4 border-t border-border pt-3 text-[12px] text-muted-foreground">
                {(receipts ?? []).map((r) => (
                  <div key={r.id}>
                    {when(r.received_at)}: {(r.items as { quantity: number; item_id: string }[]).map((x) => `${qty(Number(x.quantity))} ${itemName[x.item_id]}`).join(", ")}
                  </div>
                ))}
              </div>
            )}
          </Section>
        </div>
      </div>
    </>
  );
}
