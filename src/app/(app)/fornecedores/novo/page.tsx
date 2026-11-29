import type { Metadata } from "next";
import { requirePermission } from "@/lib/session";
import { PageHeader } from "@/components/app/page-header";
import { SupplierForm } from "../supplier-form";

export const metadata: Metadata = { title: "Novo fornecedor" };

export default async function NewSupplierPage() {
  await requirePermission("manageSuppliers");
  return (
    <div className="max-w-3xl">
      <PageHeader title="Novo fornecedor" back={{ href: "/fornecedores", label: "Fornecedores" }} />
      <SupplierForm cancelHref="/fornecedores" />
    </div>
  );
}
