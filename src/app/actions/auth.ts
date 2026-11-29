"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/env";
import { PRIVACY_VERSION } from "@/lib/brand";
import { fieldErrorsFrom, type FormState } from "@/lib/form-state";
import { friendlyError } from "@/lib/errors";
import { getUser } from "@/lib/session";

const email = z.string().trim().toLowerCase().email("Informe um e-mail válido.");
const password = z.string().min(10, "A senha precisa ter ao menos 10 caracteres.").max(72, "Senha muito longa.");

function authMessage(msg: string) {
  if (/invalid login credentials/i.test(msg)) return "E-mail ou senha incorretos.";
  if (/email not confirmed/i.test(msg)) return "Confirme seu e-mail pelo link que enviamos antes de entrar.";
  if (/rate limit|too many/i.test(msg)) return "Muitas tentativas. Aguarde alguns minutos e tente novamente.";
  if (/already registered|already been registered/i.test(msg)) return "Este e-mail já possui cadastro. Entre ou recupere a senha.";
  if (/weak|pwned/i.test(msg)) return "Senha fraca ou exposta em vazamentos. Escolha outra.";
  return "Não foi possível concluir. Tente novamente.";
}

export async function signInAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ email, password: z.string().min(1, "Informe a senha.") }).safeParse(Object.fromEntries(form));
  const values = { email: String(form.get("email") ?? "") };
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error !== null) return { error: authMessage(error.message), values };
  const next = String(form.get("next") ?? "");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/painel");
}

export async function signUpAction(_: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({
    full_name: z.string().trim().min(3, "Informe seu nome completo.").max(120),
    email,
    password,
    accept: z.literal("on", { message: "É preciso aceitar o aviso de privacidade." }),
  });
  const values = { full_name: String(form.get("full_name") ?? ""), email: String(form.get("email") ?? "") };
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message, fieldErrors: fieldErrorsFrom(parsed.error.issues), values };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.full_name, privacy_version: PRIVACY_VERSION },
      emailRedirectTo: `${SITE_URL}/auth/confirmar?next=/comecar`,
    },
  });
  if (error !== null) return { error: authMessage(error.message), values };

  if (data.session) {
    await supabase
      .from("profiles")
      .update({ full_name: parsed.data.full_name, privacy_version: PRIVACY_VERSION, privacy_accepted_at: new Date().toISOString() })
      .eq("id", data.user!.id);
    redirect("/comecar");
  }
  return { ok: "Enviamos um link de confirmação para o seu e-mail. Abra-o para ativar a conta.", values };
}

export async function requestPasswordResetAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ email }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${SITE_URL}/auth/confirmar?next=/redefinir-senha`,
  });
  // Mesma resposta exista ou não a conta (evita descobrir e-mails cadastrados).
  return { ok: "Se o e-mail estiver cadastrado, você receberá um link para criar uma nova senha." };
}

export async function updatePasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z
    .object({ password, confirm: z.string() })
    .refine((v) => v.password === v.confirm, { message: "As senhas não conferem.", path: ["confirm"] })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const user = await getUser();
  if (!user) return { error: "O link expirou. Solicite uma nova recuperação de senha." };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error !== null) return { error: authMessage(error.message) };
  return { ok: "Senha atualizada.", redirectTo: "/painel" };
}

export async function acceptPrivacyAction(_: FormState, form: FormData): Promise<FormState> {
  if (form.get("accept") !== "on") return { error: "É preciso aceitar o aviso de privacidade para continuar." };
  const user = await getUser();
  if (!user) redirect("/entrar");
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ privacy_version: PRIVACY_VERSION, privacy_accepted_at: new Date().toISOString() })
    .eq("id", user.id);
  if (error !== null) return { error: friendlyError(error) };
  redirect("/painel");
}

export async function createCompanyAction(_: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({
    name: z.string().trim().min(2, "Informe o nome da empresa.").max(120),
    legal_name: z.string().trim().max(160).optional().or(z.literal("")),
    cnpj: z
      .string()
      .trim()
      .optional()
      .or(z.literal(""))
      .refine((v) => !v || v.replace(/\D/g, "").length === 14, "CNPJ deve ter 14 dígitos."),
  });
  const values = Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)]));
  const parsed = schema.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const user = await getUser();
  if (!user) redirect("/entrar");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_company", {
    p_name: parsed.data.name,
    p_legal_name: parsed.data.legal_name || null,
    p_cnpj: parsed.data.cnpj || null,
  });
  if (error !== null) return { error: friendlyError(error), values };
  const { cookies } = await import("next/headers");
  (await cookies()).set("lt_company", String(data), { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production", maxAge: 31536000 });
  redirect("/painel?bemvindo=1");
}
