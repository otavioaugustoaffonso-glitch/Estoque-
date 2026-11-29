"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { actionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";
import type { ActionResult, FormState } from "@/lib/form-state";
import { formValues, optionalText, requiredNumber, uuid } from "@/lib/validation";
import { normalizeForecast } from "@/lib/domain";

export async function requestPurchaseAction(_: FormState, form: FormData): Promise<FormState> {
  const values = formValues(form);
  const { ctx, error } = await actionContext("requestPurchase");
  if (error !== null) return { error, values };
  const parsed = z
    .object({
      product_id: uuid,
      quantity: requiredNumber({ min: 0.001, label: "Quantidade" }),
      needed_by: z.preprocess((v) => (v === "" ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable()),
      reason: optionalText(500),
    })
    .safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const supabase = await createClient();
  const { error: e } = await supabase.from("purchase_requests").insert({
    company_id: ctx.company.id,
    product_id: parsed.data.product_id,
    quantity: parsed.data.quantity,
    needed_by: parsed.data.needed_by,
    reason: parsed.data.reason,
    requested_by: ctx.user.id,
  });
  if (e) return { error: friendlyError(e), values };
  revalidatePath("/compras");
  revalidatePath(`/produtos/${parsed.data.product_id}`);
  return { ok: "Solicitação de compra enviada.", at: Date.now() };
}

export async function decideRequestAction(requestId: string, approve: boolean): Promise<ActionResult> {
  const { error } = await actionContext("decideRequest");
  if (error !== null) return { ok: false, error };
  const supabase = await createClient();
  const { error: e } = await supabase.rpc("decide_purchase_request", { p_request: requestId, p_approve: approve });
  if (e) return { ok: false, error: friendlyError(e) };
  revalidatePath("/compras");
  return { ok: true, message: approve ? "Solicitação aprovada." : "Solicitação recusada." };
}

const orderSchema = z.object({
  supplier_id: uuid,
  warehouse_id: uuid,
  expected_at: z.preprocess((v) => (v === "" ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable()),
  notes: optionalText(1000),
  source: z.enum(["manual", "recommendation"]).default("manual"),
  items: z
    .array(
      z.object({
        product_id: uuid,
        quantity: z.number().positive("Quantidade deve ser maior que zero."),
        unit_price: z.number().min(0, "Preço inválido."),
      }),
    )
    .min(1, "Inclua ao menos um item."),
  request_ids: z.array(uuid).optional(),
});

export type OrderInput = z.infer<typeof orderSchema>;

export async function createPurchaseOrderAction(input: OrderInput): Promise<ActionResult> {
  const { error } = await actionContext("createPurchaseOrder");
  if (error !== null) return { ok: false, error };
  const parsed = orderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { data, error: e } = await supabase.rpc("create_purchase_order", {
    p_supplier: parsed.data.supplier_id,
    p_warehouse: parsed.data.warehouse_id,
    p_items: parsed.data.items,
    p_expected_at: parsed.data.expected_at,
    p_notes: parsed.data.notes ?? null,
    p_source: parsed.data.source,
    p_request_ids: parsed.data.request_ids?.length ? parsed.data.request_ids : null,
  });
  if (e) return { ok: false, error: friendlyError(e) };
  revalidatePath("/compras");
  return { ok: true, message: "Pedido criado.", data };
}

/**
 * Gera pedidos a partir das recomendações do motor de previsão: agrupa os
 * produtos selecionados pelo fornecedor sugerido (um pedido por fornecedor).
 */
export async function createOrdersFromRecommendationsAction(productIds: string[], warehouseId: string): Promise<ActionResult> {
  const { ctx, error } = await actionContext("createPurchaseOrder");
  if (error !== null) return { ok: false, error };
  if (!ctx.company.plan.features.purchasing) return { ok: false, error: "Gestão de compras não está incluída no plano atual." };
  const ids = z.array(uuid).min(1, "Selecione ao menos um produto.").safeParse(productIds);
  if (!ids.success) return { ok: false, error: ids.error.issues[0].message };
  const supabase = await createClient();
  // Recalcula no servidor: nunca confia em quantidades enviadas pelo navegador.
  const { data } = await supabase.from("product_forecast").select("*").eq("company_id", ctx.company.id).in("product_id", ids.data);
  const rows = (data ?? []).map(normalizeForecast).filter((r) => r.recommended_qty > 0);
  const withoutSupplier = rows.filter((r) => !r.suggested_supplier_id);
  const groups = new Map<string, typeof rows>();
  for (const r of rows.filter((r) => r.suggested_supplier_id)) {
    const list = groups.get(r.suggested_supplier_id!) ?? [];
    list.push(r);
    groups.set(r.suggested_supplier_id!, list);
  }
  if (groups.size === 0) return { ok: false, error: "Nenhum dos produtos selecionados tem fornecedor vinculado ou quantidade a comprar." };

  const created: string[] = [];
  for (const [supplierId, items] of groups) {
    const { data: id, error: e } = await supabase.rpc("create_purchase_order", {
      p_supplier: supplierId,
      p_warehouse: warehouseId,
      p_items: items.map((i) => ({ product_id: i.product_id, quantity: i.recommended_qty, unit_price: i.suggested_unit_price })),
      p_expected_at: null,
      p_notes: "Gerado a partir das recomendações de reposição.",
      p_source: "recommendation",
      p_request_ids: null,
    });
    if (e) return { ok: false, error: `${created.length} pedido(s) criados; falha no seguinte: ${friendlyError(e)}` };
    created.push(String(id));
  }
  revalidatePath("/compras");
  revalidatePath("/painel");
  const note = withoutSupplier.length ? ` ${withoutSupplier.length} produto(s) sem fornecedor vinculado ficaram de fora.` : "";
  return { ok: true, message: `${created.length} pedido(s) de compra criado(s).${note}`, data: created };
}

async function simpleRpc(fn: string, args: Record<string, unknown>, permission: Parameters<typeof actionContext>[0], ok: string, orderId: string): Promise<ActionResult> {
  const { error } = await actionContext(permission);
  if (error !== null) return { ok: false, error };
  const supabase = await createClient();
  const { error: e } = await supabase.rpc(fn, args);
  if (e) return { ok: false, error: friendlyError(e) };
  revalidatePath(`/compras/${orderId}`);
  revalidatePath("/compras");
  return { ok: true, message: ok };
}

export async function approveOrderAction(orderId: string) {
  return simpleRpc("approve_purchase_order", { p_order: orderId }, "approvePurchaseOrder", "Pedido aprovado.", orderId);
}

export async function sendOrderAction(_: FormState, form: FormData): Promise<FormState> {
  const orderId = String(form.get("order_id") ?? "");
  const expected = String(form.get("expected_at") ?? "") || null;
  if (expected && !/^\d{4}-\d{2}-\d{2}$/.test(expected)) return { error: "Data prevista inválida." };
  const r = await simpleRpc("send_purchase_order", { p_order: orderId, p_expected_at: expected }, "createPurchaseOrder", "Pedido marcado como enviado ao fornecedor.", orderId);
  return r.ok ? { ok: r.message, at: Date.now() } : { error: r.error };
}

export async function cancelOrderAction(_: FormState, form: FormData): Promise<FormState> {
  const orderId = String(form.get("order_id") ?? "");
  const reason = String(form.get("reason") ?? "");
  const r = await simpleRpc("cancel_purchase_order", { p_order: orderId, p_reason: reason }, "cancelPurchaseOrder", "Pedido cancelado.", orderId);
  return r.ok ? { ok: r.message, at: Date.now() } : { error: r.error };
}

export async function receiveOrderAction(_: FormState, form: FormData): Promise<FormState> {
  const orderId = String(form.get("order_id") ?? "");
  const { error } = await actionContext("receive");
  if (error !== null) return { error };
  const items: { item_id: string; quantity: number }[] = [];
  for (const [k, v] of form.entries()) {
    if (!k.startsWith("qty_")) continue;
    const s = String(v).trim().replace(",", ".");
    if (s === "") continue;
    const n = Number(s);
    if (!Number.isFinite(n) || n < 0) return { error: "Quantidade recebida inválida." };
    if (n > 0) items.push({ item_id: k.slice(4), quantity: n });
  }
  if (items.length === 0) return { error: "Informe a quantidade recebida de ao menos um item." };
  const supabase = await createClient();
  const { error: e } = await supabase.rpc("receive_purchase_order", {
    p_order: orderId,
    p_items: items,
    p_notes: String(form.get("notes") ?? "") || null,
  });
  if (e) return { error: friendlyError(e) };
  revalidatePath(`/compras/${orderId}`);
  revalidatePath("/compras");
  revalidatePath("/painel");
  return { ok: "Recebimento registrado. O estoque foi atualizado.", at: Date.now() };
}

export async function goToOrder(id: string) {
  redirect(`/compras/${id}`);
}
