"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";
import type { FormState } from "@/lib/form-state";
import { formValues, optionalNumber, optionalText, requiredNumber, uuid } from "@/lib/validation";
import { can, SIMPLE_MOVEMENTS, type MovementType } from "@/lib/domain";

/**
 * Registra uma movimentação. Data e hora são sempre do servidor — o
 * formulário não tem campo de data, para que ninguém altere o histórico.
 */
export async function registerMovementAction(_: FormState, form: FormData): Promise<FormState> {
  const values = formValues(form);
  const { ctx, error } = await actionContext();
  if (error !== null) return { error, values };
  const kind = values.kind;
  const supabase = await createClient();
  const base = z.object({ product_id: uuid, reason: optionalText(500) });

  if (kind === "adjustment") {
    if (!can(ctx.role, "adjustInventory")) return { error: "Somente gerentes e administradores ajustam o inventário.", values };
    const p = base.extend({ warehouse_id: uuid, counted: requiredNumber({ min: 0, label: "Quantidade contada" }) }).safeParse(values);
    if (!p.success) return { error: p.error.issues[0].message, values };
    const { error: e } = await supabase.rpc("adjust_inventory", { p_product: p.data.product_id, p_warehouse: p.data.warehouse_id, p_counted: p.data.counted, p_reason: p.data.reason ?? "" });
    if (e) return { error: friendlyError(e), values };
  } else if (kind === "transfer") {
    if (!can(ctx.role, "transfer")) return { error: "Seu perfil não pode transferir entre depósitos.", values };
    const p = base.extend({ from_id: uuid, to_id: uuid, quantity: requiredNumber({ min: 0.001, label: "Quantidade" }) }).safeParse(values);
    if (!p.success) return { error: p.error.issues[0].message, values };
    const { error: e } = await supabase.rpc("transfer_stock", { p_product: p.data.product_id, p_from: p.data.from_id, p_to: p.data.to_id, p_quantity: p.data.quantity, p_reason: p.data.reason ?? null });
    if (e) return { error: friendlyError(e), values };
  } else {
    const def = SIMPLE_MOVEMENTS.find((m) => m.type === (values.type as MovementType));
    if (!def) return { error: "Selecione o tipo de movimentação.", values };
    if (!def.roles.includes(ctx.role)) return { error: "Seu perfil não pode registrar este tipo de movimentação.", values };
    const p = base
      .extend({
        warehouse_id: uuid,
        quantity: requiredNumber({ min: 0.001, label: "Quantidade" }),
        unit_cost: optionalNumber({ min: 0, label: "Custo unitário" }),
      })
      .safeParse(values);
    if (!p.success) return { error: p.error.issues[0].message, values };
    if (def.reasonRequired && (p.data.reason ?? "").length < 3) return { error: "Informe a justificativa.", values };
    const { error: e } = await supabase.rpc("register_movement", {
      p_product: p.data.product_id,
      p_warehouse: p.data.warehouse_id,
      p_type: def.type,
      p_quantity: p.data.quantity,
      p_reason: p.data.reason ?? null,
      p_unit_cost: p.data.unit_cost ?? null,
    });
    if (e) return { error: friendlyError(e), values };
  }
  revalidatePath("/", "layout");
  // Mantém produto e depósito para registros em sequência.
  return { ok: "Movimentação registrada.", at: Date.now(), values: { kind, type: values.type ?? "", product_id: values.product_id, warehouse_id: values.warehouse_id ?? "" } };
}
