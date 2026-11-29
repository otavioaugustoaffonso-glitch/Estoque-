import type { Metadata } from "next";
import { requireFeature } from "@/lib/session";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getForecast, getSuppliersLite, getWarehouses } from "@/lib/queries";
import { can } from "@/lib/domain";
import { PageHeader } from "@/components/app/page-header";
import { OrderBuilder } from "./order-builder";

export const metadata: Metadata = { title: "Novo pedido de compra" };

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ fornecedor?: string; solicitacao?: string }> }) {
  const ctx = await requireFeature("purchasing");
  if (!can(ctx.role, "createPurchaseOrder")) redirect("/compras");
  const sp = await searchParams;
  const supabase = await createClient();
  const [suppliers, warehouses, forecast, { data: prices }, { data: request }] = await Promise.all([
    getSuppliersLite(ctx.company.id),
    getWarehouses(ctx.company.id),
    getForecast(ctx.company.id),
    supabase.from("supplier_products").select("supplier_id, product_id, unit_price").eq("company_id", ctx.company.id),
    sp.solicitacao
      ? supabase.from("purchase_requests").select("id, product_id, quantity, status").eq("id", sp.solicitacao).eq("company_id", ctx.company.id).in("status", ["pending", "approved"]).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const products = forecast
    .map((f) => ({
      id: f.product_id,
      name: f.name,
      internal_code: f.internal_code,
      sku: f.sku,
      barcode: f.barcode,
      unit: f.unit,
      available: f.available,
      unit_cost: f.unit_cost,
      recommended_qty: f.recommended_qty,
      suggested_supplier_id: f.suggested_supplier_id,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const priceMap: Record<string, number> = {};
  for (const p of prices ?? []) priceMap[`${p.supplier_id}:${p.product_id}`] = Number(p.unit_price);
  const reqProduct = request ? products.find((p) => p.id === request.product_id) : undefined;
  const initialSupplier = sp.fornecedor ?? reqProduct?.suggested_supplier_id ?? "";

  return (
    <div className="max-w-4xl">
      <PageHeader title="Novo pedido de compra" back={{ href: "/compras", label: "Compras" }} description="Preços são preenchidos pela última cotação do fornecedor e podem ser ajustados." />
      <OrderBuilder
        suppliers={suppliers}
        warehouses={warehouses.filter((w) => w.active)}
        products={products}
        priceMap={priceMap}
        initialSupplier={initialSupplier}
        initialItems={request && reqProduct ? [{ product_id: reqProduct.id, quantity: Number(request.quantity) }] : []}
        requestIds={request ? [request.id] : []}
        needsApproval={ctx.role === "buyer"}
      />
    </div>
  );
}
