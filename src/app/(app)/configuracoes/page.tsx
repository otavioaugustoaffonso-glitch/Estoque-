import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireContext } from "@/lib/session";
import { can } from "@/lib/domain";
import { createClient } from "@/lib/supabase/server";
import { CompanyForm } from "./company-form";

export const metadata: Metadata = { title: "Configurações" };

export default async function CompanySettingsPage() {
  const ctx = await requireContext();
  if (!can(ctx.role, "manageCompany")) redirect(can(ctx.role, "manageCatalog") ? "/configuracoes/depositos" : can(ctx.role, "viewAudit") ? "/configuracoes/auditoria" : "/conta");
  const supabase = await createClient();
  const { data } = await supabase.from("companies").select("*").eq("id", ctx.company.id).single();
  return <CompanyForm initial={data} />;
}
