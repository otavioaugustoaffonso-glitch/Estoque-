import type { Metadata } from "next";
import { requirePermission } from "@/lib/session";
import { getCategories, getWarehouses } from "@/lib/queries";
import { PageHeader } from "@/components/app/page-header";
import { ProductForm } from "../product-form";

export const metadata: Metadata = { title: "Novo produto" };

export default async function NewProductPage() {
  const ctx = await requirePermission("manageCatalog");
  const [categories, warehouses] = await Promise.all([getCategories(ctx.company.id), getWarehouses(ctx.company.id)]);
  return (
    <div className="max-w-4xl">
      <PageHeader title="Novo produto" back={{ href: "/produtos", label: "Produtos" }} />
      <ProductForm categories={categories} warehouses={warehouses.filter((w) => w.active)} cancelHref="/produtos" />
    </div>
  );
}
