import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PRIVACY_VERSION } from "@/lib/brand";
import { SUPABASE_MISSING } from "@/lib/env";
import { can, type MemberRole, type Permission, type PlanFeatures, type SubscriptionStatus } from "@/lib/domain";

export const ACTIVE_COMPANY_COOKIE = "lt_company";

export type Membership = {
  company_id: string;
  role: MemberRole;
  company: {
    id: string;
    name: string;
    plan_id: string;
    subscription_status: SubscriptionStatus;
    trial_ends_at: string | null;
    is_demo: boolean;
  };
};

export type AppContext = {
  user: { id: string; email: string };
  profile: { full_name: string; email: string; privacy_version: string | null; phone: string | null };
  memberships: Membership[];
  company: Membership["company"] & {
    timezone: string;
    plan: { id: string; name: string; features: PlanFeatures; max_products: number | null; max_users: number | null };
    writable: boolean;
  };
  role: MemberRole;
  isPlatformAdmin: boolean;
};

/** Usuário autenticado (validado no servidor do Supabase Auth). */
export const getUser = cache(async () => {
  if (SUPABASE_MISSING) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
});

export const getIsPlatformAdmin = cache(async () => {
  const user = await getUser();
  if (!user) return false;
  const supabase = await createClient();
  const { data } = await supabase.from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle();
  return !!data;
});

/**
 * Contexto da requisição: usuário, empresa ativa e papel. A empresa ativa vem
 * de um cookie, mas só é aceita se o usuário for membro ativo dela.
 */
export const getContext = cache(async (): Promise<AppContext | null> => {
  const user = await getUser();
  if (!user) return null;
  const supabase = await createClient();

  const [{ data: profile }, { data: members }, isPlatformAdmin] = await Promise.all([
    supabase.from("profiles").select("full_name, email, privacy_version, phone").eq("id", user.id).maybeSingle(),
    supabase
      .from("company_members")
      .select("company_id, role, company:companies(id, name, plan_id, subscription_status, trial_ends_at, is_demo)")
      .eq("user_id", user.id)
      .eq("active", true),
    getIsPlatformAdmin(),
  ]);

  const memberships = ((members ?? []) as unknown as Membership[]).filter((m) => m.company);
  const base = {
    user: { id: user.id, email: user.email ?? "" },
    profile: profile ?? { full_name: "", email: user.email ?? "", privacy_version: null, phone: null },
    memberships,
    isPlatformAdmin,
  };
  if (memberships.length === 0) return { ...base, company: null, role: null } as unknown as AppContext;

  const wanted = (await cookies()).get(ACTIVE_COMPANY_COOKIE)?.value;
  const active = memberships.find((m) => m.company_id === wanted) ?? memberships[0];

  const { data: company } = await supabase
    .from("companies")
    .select("id, name, plan_id, subscription_status, trial_ends_at, is_demo, timezone, plan:plans(id, name, features, max_products, max_users)")
    .eq("id", active.company_id)
    .single();

  const c = company as unknown as AppContext["company"];
  const trialOk = c.subscription_status !== "trialing" || !c.trial_ends_at || new Date(c.trial_ends_at) > new Date();
  const writable = (c.subscription_status === "active" || c.subscription_status === "past_due" || c.subscription_status === "trialing") && trialOk;

  return { ...base, company: { ...c, writable }, role: active.role };
});

/** Exige sessão + empresa + aceite de privacidade. Use no topo de páginas e ações. */
export async function requireContext(): Promise<AppContext> {
  const ctx = await getContext();
  if (!ctx) redirect("/entrar");
  if (ctx.profile.privacy_version !== PRIVACY_VERSION) redirect("/aceite");
  if (!ctx.company) redirect("/comecar");
  return ctx;
}

export async function requirePermission(permission: Permission): Promise<AppContext> {
  const ctx = await requireContext();
  if (!can(ctx.role, permission)) redirect("/painel?negado=1");
  return ctx;
}

export async function requireFeature(feature: keyof PlanFeatures): Promise<AppContext> {
  const ctx = await requireContext();
  if (!ctx.company.plan.features[feature]) redirect(`/configuracoes/plano?recurso=${feature}`);
  return ctx;
}

export async function requirePlatformAdmin() {
  const user = await getUser();
  if (!user) redirect("/entrar");
  if (!(await getIsPlatformAdmin())) redirect("/painel");
  return user;
}

/** Para ações do servidor: devolve erro em vez de redirecionar. */
export async function actionContext(permission?: Permission): Promise<{ ctx: AppContext; error: null } | { ctx: null; error: string }> {
  const ctx = await getContext();
  if (!ctx || !ctx.company) return { ctx: null, error: "Sessão expirada. Entre novamente." };
  if (permission && !can(ctx.role, permission)) return { ctx: null, error: "Você não tem permissão para esta ação." };
  if (!ctx.company.writable) return { ctx: null, error: "A assinatura desta empresa não está ativa. O acesso está somente para leitura." };
  return { ctx, error: null };
}
