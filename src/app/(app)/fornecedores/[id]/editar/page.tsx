import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/app/page-header";
import { SupplierForm } from "../../supplier-form";

export const metadata: Metadata = { title: "Editar fornecedor" };

export default async function EditSupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("manageSuppliers");
  const supabase = await createClient();
  const { data } = await supabase.from("suppliers").select("*").eq("id", id).eq("company_id", ctx.company.id).maybeSingle();
  if (!data) notFound();
  return (
    <div className="max-w-3xl">
      <PageHeader title="Editar fornecedor" back={{ href: `/fornecedores/${id}`, label: data.name }} />
      <SupplierForm initial={data} cancelHref={`/fornecedores/${id}`} />
    </div>
  );
}
