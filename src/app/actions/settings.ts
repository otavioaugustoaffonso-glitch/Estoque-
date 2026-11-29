"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { friendlyError } from "@/lib/errors";
import type { ActionResult, FormState } from "@/lib/form-state";
import { formValues, optionalText, requiredNumber, uuid } from "@/lib/validation";

const companySchema = z
  .object({
    name: z.string().trim().min(2, "Informe o nome.").max(120),
    legal_name: optionalText(160),
    cnpj: z.preprocess((v) => (typeof v === "string" ? v.replace(/\D/g, "") || null : null), z.string().length(14, "CNPJ deve ter 14 dígitos.").nullable()),
    forecast_window_days: requiredNumber({ min: 7, max: 730, int: true, label: "Janela de análise" }),
    attention_margin_pct: requiredNumber({ min: 0, max: 200, label: "Margem de atenção" }),
    default_lead_time_days: requiredNumber({ min: 0, max: 365, label: "Prazo padrão" }),
    review_cycle_days: requiredNumber({ min: 1, max: 365, int: true, label: "Ciclo de compra" }),
    weight_price: requiredNumber({ min: 0, max: 1, label: "Peso do preço" }),
    weight_lead_time: requiredNumber({ min: 0, max: 1, label: "Peso do prazo" }),
    weight_reliability: requiredNumber({ min: 0, max: 1, label: "Peso da confiabilidade" }),
    allow_negative_stock: z.preprocess((v) => v === "on", z.boolean()),
    require_po_approval: z.preprocess((v) => v === "on", z.boolean()),
  })
  .refine((v) => v.weight_price + v.weight_lead_time + v.weight_reliability > 0, { message: "Ao menos um peso deve ser maior que zero." });

export async function saveCompanyAction(_: FormState, form: FormData): Promise<FormState> {
  const values = formValues(form);
  const { ctx, error } = await actionContext("manageCompany");
  if (error !== null) return { error, values };
  const parsed = companySchema.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const supabase = await createClient();
  const { error: e } = await supabase.from("companies").update(parsed.data).eq("id", ctx.company.id);
  if (e) return { error: friendlyError(e), values };
  revalidatePath("/", "layout");
  return { ok: "Configurações salvas. As previsões já foram recalculadas.", at: Date.now() };
}

const memberSchema = z.object({
  full_name: z.string().trim().min(3, "Informe o nome.").max(120),
  email: z.string().trim().toLowerCase().email("E-mail inválido."),
  role: z.enum(["admin", "manager", "buyer", "staff"]),
  password: z.string().min(10, "A senha provisória precisa ter ao menos 10 caracteres.").max(72),
});

/**
 * Cria a conta (se ainda não existir) e adiciona à empresa. A criação da conta
 * usa a chave service_role SOMENTE após confirmar que quem pede é administrador;
 * o vínculo com a empresa é gravado com a sessão do administrador (RLS).
 */
export async function addMemberAction(_: FormState, form: FormData): Promise<FormState> {
  const values = formValues(form);
  const { ctx, error } = await actionContext("manageCompany");
  if (error !== null) return { error, values: { ...values, password: "" } };
  const parsed = memberSchema.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: { ...values, password: "" } };

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return { error: "Cadastro de usuários indisponível: a chave de serviço do Supabase não está configurada no servidor." };
  }
  const { data: existing } = await admin.from("profiles").select("id").eq("email", parsed.data.email).maybeSingle();
  let userId = existing?.id as string | undefined;
  let createdNow = false;
  if (!userId) {
    const { data, error: e } = await admin.auth.admin.createUser({
      email: parsed.data.email,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: { full_name: parsed.data.full_name },
    });
    if (e || !data.user) return { error: /already/i.test(e?.message ?? "") ? "Este e-mail já possui conta." : "Não foi possível criar a conta.", values: { ...values, password: "" } };
    userId = data.user.id;
    createdNow = true;
  }
  const supabase = await createClient();
  const { data: current } = await supabase.from("company_members").select("active").eq("company_id", ctx.company.id).eq("user_id", userId).maybeSingle();
  if (current?.active) return { error: "Esta pessoa já faz parte da empresa.", values: { ...values, password: "" } };
  const { error: e } = current
    ? await supabase.from("company_members").update({ active: true, role: parsed.data.role }).eq("company_id", ctx.company.id).eq("user_id", userId)
    : await supabase.from("company_members").insert({ company_id: ctx.company.id, user_id: userId, role: parsed.data.role, created_by: ctx.user.id });
  if (e) {
    if (createdNow) await admin.auth.admin.deleteUser(userId);
    return { error: friendlyError(e), values: { ...values, password: "" } };
  }
  revalidatePath("/configuracoes/usuarios");
  return {
    ok: createdNow
      ? "Usuário criado. Informe o e-mail e a senha provisória à pessoa; ela poderá trocá-la em Minha conta."
      : "A pessoa já tinha conta e foi adicionada à empresa com a senha atual dela.",
    at: Date.now(),
  };
}

export async function updateMemberAction(userId: string, patch: { role?: string; active?: boolean }): Promise<ActionResult> {
  const { ctx, error } = await actionContext("manageCompany");
  if (error !== null) return { ok: false, error };
  const p = z.object({ role: z.enum(["admin", "manager", "buyer", "staff"]).optional(), active: z.boolean().optional() }).safeParse(patch);
  if (!p.success || !uuid.safeParse(userId).success) return { ok: false, error: "Dados inválidos." };
  const supabase = await createClient();
  const { error: e, count } = await supabase.from("company_members").update(p.data, { count: "exact" }).eq("company_id", ctx.company.id).eq("user_id", userId);
  if (e) return { ok: false, error: friendlyError(e) };
  if (!count) return { ok: false, error: "Usuário não encontrado." };
  revalidatePath("/configuracoes/usuarios");
  return { ok: true, message: p.data.active === false ? "Acesso desativado. A pessoa perdeu o acesso imediatamente." : p.data.active ? "Acesso reativado." : "Perfil atualizado." };
}

export async function saveWarehouseAction(_: FormState, form: FormData): Promise<FormState> {
  const values = formValues(form);
  const { ctx, error } = await actionContext("manageCatalog");
  if (error !== null) return { error, values };
  if (!ctx.company.plan.features.multi_warehouse) return { error: "Vários depósitos estão disponíveis a partir do plano Profissional." };
  const p = z.object({ name: z.string().trim().min(1, "Informe o nome.").max(80), code: z.string().trim().min(1, "Informe o código.").max(30) }).safeParse(values);
  if (!p.success) return { error: p.error.issues[0].message, values };
  const supabase = await createClient();
  const { error: e } = await supabase.from("warehouses").insert({ company_id: ctx.company.id, name: p.data.name, code: p.data.code.toUpperCase() });
  if (e) return { error: friendlyError(e), values };
  revalidatePath("/configuracoes/depositos");
  return { ok: "Depósito criado.", at: Date.now() };
}

export async function setWarehouseActiveAction(id: string, active: boolean): Promise<ActionResult> {
  const { ctx, error } = await actionContext("manageCatalog");
  if (error !== null) return { ok: false, error };
  const supabase = await createClient();
  if (!active) {
    const { data: lv } = await supabase.from("stock_levels").select("quantity").eq("warehouse_id", id).neq("quantity", 0).limit(1);
    if (lv?.length) return { ok: false, error: "O depósito ainda tem saldo. Transfira os produtos antes de desativar." };
  }
  const { error: e } = await supabase.from("warehouses").update({ active }).eq("id", id).eq("company_id", ctx.company.id).eq("is_default", false);
  if (e) return { ok: false, error: friendlyError(e) };
  revalidatePath("/configuracoes/depositos");
  return { ok: true, message: active ? "Depósito reativado." : "Depósito desativado." };
}

export async function deleteCategoryAction(id: string): Promise<ActionResult> {
  const { ctx, error } = await actionContext("manageCatalog");
  if (error !== null) return { ok: false, error };
  const supabase = await createClient();
  const { error: e } = await supabase.from("categories").delete().eq("id", id).eq("company_id", ctx.company.id);
  if (e) return { ok: false, error: friendlyError(e) };
  revalidatePath("/configuracoes/categorias");
  return { ok: true, message: "Categoria removida. Os produtos ficaram sem categoria." };
}

export async function toggleAlertRecipientAction(userId: string, level: string, channel: string, enabled: boolean): Promise<ActionResult> {
  const { ctx, error } = await actionContext("manageCompany");
  if (error !== null) return { ok: false, error };
  const p = z.object({ level: z.enum(["critical", "urgent", "attention"]), channel: z.enum(["email", "whatsapp"]) }).safeParse({ level, channel });
  if (!p.success) return { ok: false, error: "Dados inválidos." };
  const supabase = await createClient();
  const { error: e } = enabled
    ? await supabase.from("alert_recipients").upsert({ company_id: ctx.company.id, user_id: userId, level: p.data.level, channel: p.data.channel, enabled: true })
    : await supabase.from("alert_recipients").delete().eq("company_id", ctx.company.id).eq("user_id", userId).eq("level", p.data.level).eq("channel", p.data.channel);
  if (e) return { ok: false, error: friendlyError(e) };
  revalidatePath("/configuracoes/alertas");
  return { ok: true, message: "Preferência salva." };
}
