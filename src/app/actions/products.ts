"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { actionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";
import { fieldErrorsFrom, type ActionResult, type FormState } from "@/lib/form-state";
import { formValues, optionalNumber, optionalText, optionalUuid, requiredNumber, uuid } from "@/lib/validation";

const productSchema = z
  .object({
    name: z.string().trim().min(1, "Informe o nome.").max(160),
    internal_code: z.string().trim().min(1, "Informe o código interno.").max(60),
    sku: optionalText(60),
    barcode: optionalText(60),
    category_id: optionalUuid,
    description: optionalText(2000),
    unit: z.string().trim().min(1).max(12),
    min_stock: requiredNumber({ min: 0, label: "Estoque mínimo" }),
    max_stock: optionalNumber({ min: 0, label: "Estoque máximo" }),
    safety_stock: requiredNumber({ min: 0, label: "Estoque de segurança" }),
    location: optionalText(80),
    unit_cost: requiredNumber({ min: 0, label: "Custo unitário" }),
    lead_time_days: optionalNumber({ min: 0, max: 365, label: "Prazo de reposição" }),
    forecast_window_days: optionalNumber({ min: 7, max: 730, int: true, label: "Janela de análise" }),
    consumption_mode: z.enum(["auto", "manual"]),
    manual_daily_consumption: optionalNumber({ min: 0, label: "Consumo médio informado" }),
  })
  .refine((v) => v.max_stock === null || v.max_stock >= v.min_stock, { message: "O estoque máximo deve ser maior ou igual ao mínimo.", path: ["max_stock"] })
  .refine((v) => v.consumption_mode !== "manual" || v.manual_daily_consumption !== null, {
    message: "Informe o consumo médio diário para usar o modo manual.",
    path: ["manual_daily_consumption"],
  });

export async function saveProductAction(_: FormState, form: FormData): Promise<FormState> {
  const values = formValues(form);
  const { ctx, error } = await actionContext("manageCatalog");
  if (error !== null) return { error, values };
  const parsed = productSchema.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, fieldErrors: fieldErrorsFrom(parsed.error.issues), values };

  const supabase = await createClient();
  const id = values.id;
  if (id) {
    const { error: e } = await supabase.from("products").update(parsed.data).eq("id", id).eq("company_id", ctx.company.id);
    if (e) return { error: friendlyError(e), values };
    revalidatePath(`/produtos/${id}`);
    redirect(`/produtos/${id}?salvo=1`);
  }

  const { data, error: e } = await supabase
    .from("products")
    .insert({ ...parsed.data, company_id: ctx.company.id, created_by: ctx.user.id })
    .select("id")
    .single();
  if (e) return { error: friendlyError(e), values };

  const initial = optionalNumber({ min: 0, label: "Saldo inicial" }).safeParse(values.initial_quantity);
  if (initial.success && initial.data && initial.data > 0 && values.warehouse_id) {
    const { error: e2 } = await supabase.rpc("set_initial_stock", {
      p_product: data.id,
      p_warehouse: values.warehouse_id,
      p_quantity: initial.data,
      p_unit_cost: parsed.data.unit_cost,
    });
    if (e2) return { error: `Produto criado, mas o saldo inicial não foi registrado: ${friendlyError(e2)}` };
  }
  revalidatePath("/produtos");
  redirect(`/produtos/${data.id}?criado=1`);
}

export async function archiveProductAction(productId: string): Promise<ActionResult> {
  const { error } = await actionContext("manageCatalog");
  if (error !== null) return { ok: false, error };
  const supabase = await createClient();
  const { data, error: e } = await supabase.rpc("delete_or_archive_product", { p_product: productId });
  if (e) return { ok: false, error: friendlyError(e) };
  revalidatePath("/produtos");
  if (data === "deleted") redirect("/produtos?excluido=1");
  return { ok: true, message: "Produto arquivado. O histórico foi preservado." };
}

export async function reactivateProductAction(productId: string): Promise<ActionResult> {
  const { ctx, error } = await actionContext("manageCatalog");
  if (error !== null) return { ok: false, error };
  const supabase = await createClient();
  const { error: e } = await supabase.from("products").update({ active: true }).eq("id", productId).eq("company_id", ctx.company.id);
  if (e) return { ok: false, error: friendlyError(e) };
  revalidatePath(`/produtos/${productId}`);
  return { ok: true, message: "Produto reativado." };
}

const linkSchema = z.object({
  product_id: uuid,
  supplier_id: uuid,
  unit_price: requiredNumber({ min: 0, label: "Preço" }),
  lead_time_days: optionalNumber({ min: 0, max: 365, label: "Prazo" }),
  min_order_qty: optionalNumber({ min: 0, label: "Lote mínimo" }),
});

/** Vincula fornecedor ao produto ou registra nova cotação (preço/prazo). */
export async function recordQuoteAction(_: FormState, form: FormData): Promise<FormState> {
  const values = formValues(form);
  const { error } = await actionContext("manageSuppliers");
  if (error !== null) return { error, values };
  const parsed = linkSchema.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const supabase = await createClient();
  const { error: e } = await supabase.rpc("record_quote", {
    p_supplier: parsed.data.supplier_id,
    p_product: parsed.data.product_id,
    p_unit_price: parsed.data.unit_price,
    p_lead_time_days: parsed.data.lead_time_days,
    p_min_order_qty: parsed.data.min_order_qty,
  });
  if (e) return { error: friendlyError(e), values };
  revalidatePath(`/produtos/${parsed.data.product_id}`);
  revalidatePath(`/fornecedores/${parsed.data.supplier_id}`);
  return { ok: "Cotação registrada.", at: Date.now() };
}

export async function unlinkSupplierAction(productId: string, supplierId: string): Promise<ActionResult> {
  const { ctx, error } = await actionContext("manageSuppliers");
  if (error !== null) return { ok: false, error };
  const supabase = await createClient();
  const { error: e } = await supabase
    .from("supplier_products")
    .delete()
    .eq("product_id", productId)
    .eq("supplier_id", supplierId)
    .eq("company_id", ctx.company.id);
  if (e) return { ok: false, error: friendlyError(e) };
  revalidatePath(`/produtos/${productId}`);
  return { ok: true, message: "Fornecedor desvinculado do produto." };
}

export async function createCategoryAction(_: FormState, form: FormData): Promise<FormState> {
  const { ctx, error } = await actionContext("manageCatalog");
  if (error !== null) return { error };
  const name = z.string().trim().min(1, "Informe o nome.").max(80).safeParse(form.get("name"));
  if (!name.success) return { error: name.error.issues[0].message };
  const supabase = await createClient();
  const { error: e } = await supabase.from("categories").insert({ company_id: ctx.company.id, name: name.data });
  if (e) return { error: friendlyError(e) };
  revalidatePath("/", "layout");
  return { ok: "Categoria criada.", at: Date.now() };
}
