import type { Metadata } from "next";
import { requireContext } from "@/lib/session";
import { getForecast, getWarehouses } from "@/lib/queries";
import { PageHeader } from "@/components/app/page-header";
import { MovementForm } from "./movement-form";

export const metadata: Metadata = { title: "Registrar movimentação" };

export default async function NewMovementPage({ searchParams }: { searchParams: Promise<{ produto?: string }> }) {
  const ctx = await requireContext();
  const sp = await searchParams;
  const [forecast, warehouses] = await Promise.all([getForecast(ctx.company.id), getWarehouses(ctx.company.id)]);
  const products = forecast
    .map((f) => ({ id: f.product_id, name: f.name, internal_code: f.internal_code, sku: f.sku, barcode: f.barcode, unit: f.unit, available: f.available }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Registrar movimentação"
        description="O estoque é atualizado na hora. Data, hora e responsável são registrados automaticamente pelo sistema."
        back={{ href: "/movimentacoes", label: "Movimentações" }}
      />
      <MovementForm products={products} warehouses={warehouses.filter((w) => w.active)} role={ctx.role} defaultProduct={sp.produto} />
    </div>
  );
}
