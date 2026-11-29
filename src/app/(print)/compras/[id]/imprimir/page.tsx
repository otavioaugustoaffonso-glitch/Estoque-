import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireFeature } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { formatCnpj, fullDate, money, qty, when } from "@/lib/format";
import { PO_STATUS_LABEL, type PoStatus } from "@/lib/domain";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = { title: "Pedido de compra" };

export default async function PrintOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireFeature("purchasing");
  const supabase = await createClient();
  const { data: o } = await supabase
    .from("purchase_orders")
    .select("*, supplier:suppliers(name, cnpj, email, phone, contact_name), warehouse:warehouses(name), company:companies(name, legal_name, cnpj)")
    .eq("id", id)
    .eq("company_id", ctx.company.id)
    .maybeSingle();
  if (!o) notFound();
  const { data: items } = await supabase.from("purchase_order_items").select("quantity, unit_price, product:products(name, internal_code, unit), supplier_sku:product_id").eq("order_id", id);
  const c = o.company as { name: string; legal_name: string | null; cnpj: string | null };
  const s = o.supplier as { name: string; cnpj: string | null; email: string | null; phone: string | null; contact_name: string | null };
  return (
    <article className="text-[12.5px] text-ink">
      <header className="flex items-start justify-between border-b border-ink pb-4">
        <div>
          <div className="text-[18px] font-semibold">{c.legal_name || c.name}</div>
          {c.cnpj && <div className="num text-muted-foreground">CNPJ {formatCnpj(c.cnpj)}</div>}
        </div>
        <div className="text-right">
          <div className="text-label">Pedido de compra</div>
          <div className="num text-[22px] font-semibold">nº {o.number}</div>
          <div className="text-muted-foreground">{when(o.created_at)}</div>
        </div>
      </header>
      <section className="grid grid-cols-2 gap-6 py-5">
        <div>
          <div className="text-label mb-1">Fornecedor</div>
          <div className="font-medium">{s.name}</div>
          <div className="num text-ink-2">{[s.cnpj && `CNPJ ${formatCnpj(s.cnpj)}`, s.contact_name, s.phone, s.email].filter(Boolean).join(" · ")}</div>
        </div>
        <div>
          <div className="text-label mb-1">Entrega</div>
          <div>{(o.warehouse as { name: string }).name}</div>
          <div className="num text-ink-2">Prevista: {o.expected_at ? fullDate(o.expected_at) : "a combinar"}</div>
          <div className="text-ink-2">Situação: {PO_STATUS_LABEL[o.status as PoStatus]}</div>
        </div>
      </section>
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-y border-ink text-left text-[11px] uppercase">
            <th className="py-1.5">Código</th>
            <th className="py-1.5">Produto</th>
            <th className="py-1.5 text-right">Qtd.</th>
            <th className="py-1.5 text-right">Preço unit.</th>
            <th className="py-1.5 text-right">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {(items ?? []).map((i, k) => {
            const p = i.product as unknown as { name: string; internal_code: string; unit: string };
            return (
              <tr key={k} className="border-b border-border">
                <td className="num py-1.5">{p.internal_code}</td>
                <td className="py-1.5">{p.name}</td>
                <td className="num py-1.5 text-right">
                  {qty(Number(i.quantity))} {p.unit}
                </td>
                <td className="num py-1.5 text-right">{money(Number(i.unit_price))}</td>
                <td className="num py-1.5 text-right">{money(Number(i.quantity) * Number(i.unit_price))}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={4} className="py-2 text-right font-semibold">
              Total
            </td>
            <td className="num py-2 text-right text-[14px] font-semibold">{money(Number(o.total_amount))}</td>
          </tr>
        </tfoot>
      </table>
      {o.notes && <p className="mt-4 text-ink-2">Observações: {o.notes}</p>}
      <footer className="mt-10 border-t border-border pt-2 text-[10.5px] text-muted-foreground">Emitido pelo {BRAND.name}</footer>
    </article>
  );
}
