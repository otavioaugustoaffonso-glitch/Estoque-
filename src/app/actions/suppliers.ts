"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { actionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";
import { fieldErrorsFrom, type ActionResult, type FormState } from "@/lib/form-state";
import { formValues, optionalNumber, optionalText } from "@/lib/validation";

const supplierSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome.").max(160),
  cnpj: z.preprocess(
    (v) => (typeof v === "string" ? v.replace(/\D/g, "") || null : null),
    z.string().length(14, "CNPJ deve ter 14 dígitos.").nullable(),
  ),
  contact_name: optionalText(120),
  phone: optionalText(40),
  email: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim().toLowerCase() : null), z.string().email("E-mail inválido.").nullable()),
  declared_lead_time_days: optionalNumber({ min: 0, max: 365, label: "Prazo médio informado" }),
  notes: optionalText(2000),
});

export async function saveSupplierAction(_: FormState, form: FormData): Promise<FormState> {
  const values = formValues(form);
  const { ctx, error } = await actionContext("manageSuppliers");
  if (error !== null) return { error, values };
  const parsed = supplierSchema.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, fieldErrors: fieldErrorsFrom(parsed.error.issues), values };
  const supabase = await createClient();
  if (values.id) {
    const { error: e } = await supabase.from("suppliers").update(parsed.data).eq("id", values.id).eq("company_id", ctx.company.id);
    if (e) return { error: friendlyError(e), values };
    revalidatePath(`/fornecedores/${values.id}`);
    redirect(`/fornecedores/${values.id}?salvo=1`);
  }
  const { data, error: e } = await supabase
    .from("suppliers")
    .insert({ ...parsed.data, company_id: ctx.company.id, created_by: ctx.user.id })
    .select("id")
    .single();
  if (e) return { error: friendlyError(e), values };
  revalidatePath("/fornecedores");
  redirect(`/fornecedores/${data.id}?criado=1`);
}

export async function setSupplierActiveAction(id: string, active: boolean): Promise<ActionResult> {
  const { ctx, error } = await actionContext("manageSuppliers");
  if (error !== null) return { ok: false, error };
  const supabase = await createClient();
  const { error: e } = await supabase.from("suppliers").update({ active }).eq("id", id).eq("company_id", ctx.company.id);
  if (e) return { ok: false, error: friendlyError(e) };
  revalidatePath(`/fornecedores/${id}`);
  revalidatePath("/fornecedores");
  return { ok: true, message: active ? "Fornecedor reativado." : "Fornecedor desativado. Ele não será mais recomendado." };
}
