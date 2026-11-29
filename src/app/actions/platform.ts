"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getIsPlatformAdmin } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";
import type { FormState } from "@/lib/form-state";

export async function setSubscriptionAction(_: FormState, form: FormData): Promise<FormState> {
  if (!(await getIsPlatformAdmin())) return { error: "Acesso restrito à administração da plataforma." };
  const p = z
    .object({
      company_id: z.string().uuid(),
      plan_id: z.enum(["basico", "profissional", "empresarial"]),
      status: z.enum(["trialing", "active", "past_due", "canceled"]),
      trial_ends_at: z.preprocess((v) => (v ? v : null), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable()),
    })
    .safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.rpc("platform_set_subscription", {
    p_company: p.data.company_id,
    p_plan: p.data.plan_id,
    p_status: p.data.status,
    p_trial_ends_at: p.data.trial_ends_at ? `${p.data.trial_ends_at}T23:59:59-03:00` : null,
  });
  if (error) return { error: friendlyError(error) };
  revalidatePath("/plataforma");
  return { ok: "Assinatura atualizada.", at: Date.now() };
}
