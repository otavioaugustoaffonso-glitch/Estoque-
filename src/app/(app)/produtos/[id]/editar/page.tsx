import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { getCategories, getWarehouses } from "@/lib/queries";
import { PageHeader } from "@/components/app/page-header";
import { ProductForm } from "../../product-form";

export const metadata: Metadata = { title: "Editar produto" };

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("manageCatalog");
  const supabase = await createClient();
  const { data: product } = await supabase.from("products").select("*").eq("id", id).eq("company_id", ctx.company.id).maybeSingle();
  if (!product) notFound();
  const [categories, warehouses] = await Promise.all([getCategories(ctx.company.id), getWarehouses(ctx.company.id)]);
  return (
    <div className="max-w-4xl">
      <PageHeader title="Editar produto" description={product.name} back={{ href: `/produtos/${id}`, label: product.name }} />
      <ProductForm initial={product} categories={categories} warehouses={warehouses} cancelHref={`/produtos/${id}`} />
    </div>
  );
}
