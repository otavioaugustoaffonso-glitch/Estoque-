"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";
import type { ActionResult, FormState } from "@/lib/form-state";
import { formValues } from "@/lib/validation";

export async function updateProfileAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) return { error: "Sessão expirada." };
  const values = formValues(form);
  const p = z
    .object({
      full_name: z.string().trim().min(3, "Informe seu nome.").max(120),
      phone: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.replace(/[^\d+]/g, "") : null), z.string().min(10, "Telefone inválido (inclua DDD).").max(16).nullable()),
    })
    .safeParse(values);
  if (!p.success) return { error: p.error.issues[0].message, values };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update(p.data).eq("id", user.id);
  if (error) return { error: friendlyError(error), values };
  await supabase.auth.updateUser({ data: { full_name: p.data.full_name } });
  revalidatePath("/", "layout");
  return { ok: "Dados atualizados.", at: Date.now() };
}

export async function changeEmailAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) return { error: "Sessão expirada." };
  const email = z.string().trim().toLowerCase().email("E-mail inválido.").safeParse(form.get("email"));
  if (!email.success) return { error: email.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ email: email.data });
  if (error) return { error: "Não foi possível alterar o e-mail. Ele pode já estar em uso." };
  return { ok: "Enviamos um link de confirmação para o novo e-mail. A troca é concluída ao confirmar.", at: Date.now() };
}

export async function changePasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) return { error: "Sessão expirada." };
  const p = z
    .object({ password: z.string().min(10, "A senha precisa ter ao menos 10 caracteres.").max(72), confirm: z.string() })
    .refine((v) => v.password === v.confirm, { message: "As senhas não conferem." })
    .safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: p.data.password });
  if (error) return { error: /weak|pwned/i.test(error.message) ? "Senha fraca ou exposta em vazamentos. Escolha outra." : "Não foi possível alterar a senha." };
  return { ok: "Senha alterada.", at: Date.now() };
}

/** Pedido de exclusão (LGPD). Registrado para atendimento pelo encarregado. */
export async function requestDeletionAction(): Promise<ActionResult> {
  const user = await getUser();
  if (!user) return { ok: false, error: "Sessão expirada." };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ deletion_requested_at: new Date().toISOString() }).eq("id", user.id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/conta");
  return { ok: true, message: "Pedido de exclusão registrado. Você receberá retorno pelo e-mail cadastrado." };
}

export async function signOutEverywhereAction(): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "global" });
  if (error) return { ok: false, error: "Não foi possível encerrar as sessões." };
  return { ok: true, message: "Todas as sessões foram encerradas." };
}
