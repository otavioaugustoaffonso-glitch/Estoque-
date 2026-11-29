import type { Metadata } from "next";
import { requireContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { SUBSCRIPTION_LABEL } from "@/lib/domain";
import { int, money, shortDate } from "@/lib/format";
import { Section } from "@/components/app/section";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Plano e assinatura" };

const FEATURE_LABEL: Record<string, string> = {
  forecast: "Previsão inteligente de reposição",
  supplier_compare: "Comparação e recomendação de fornecedores",
  purchasing: "Gestão de compras e recebimentos",
  advanced_reports: "Relatórios avançados",
  multi_warehouse: "Vários depósitos",
  api_access: "Integrações via API (ERP, PDV, e-commerce)",
};

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ recurso?: string }> }) {
  const ctx = await requireContext();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: plans }, { count: products }, { count: users }] = await Promise.all([
    supabase.from("plans").select("*").order("sort_order"),
    supabase.from("products").select("id", { count: "exact", head: true }).eq("company_id", ctx.company.id).eq("active", true),
    supabase.from("company_members").select("user_id", { count: "exact", head: true }).eq("company_id", ctx.company.id).eq("active", true),
  ]);
  return (
    <div className="flex flex-col gap-6">
      {sp.recurso && FEATURE_LABEL[sp.recurso] && (
        <div className="rounded-md border border-border bg-attention-bg px-3 py-2 text-[13px] text-attention" role="status">
          “{FEATURE_LABEL[sp.recurso]}” não está incluído no plano atual da empresa.
        </div>
      )}
      <Section title="Assinatura atual">
        <dl className="grid gap-4 sm:grid-cols-4">
          <div>
            <dt className="text-label">Plano</dt>
            <dd className="mt-1 text-[15px] font-semibold text-ink">{ctx.company.plan.name}</dd>
          </div>
          <div>
            <dt className="text-label">Situação</dt>
            <dd className="mt-1 text-[15px] font-semibold text-ink">
              {SUBSCRIPTION_LABEL[ctx.company.subscription_status]}
              {ctx.company.subscription_status === "trialing" && ctx.company.trial_ends_at && <span className="text-[12.5px] font-normal text-muted-foreground"> até {shortDate(ctx.company.trial_ends_at)}</span>}
            </dd>
          </div>
          <div>
            <dt className="text-label">Produtos ativos</dt>
            <dd className="num mt-1 text-[15px] font-semibold text-ink">
              {int(products ?? 0)}
              {ctx.company.plan.max_products ? <span className="font-normal text-muted-foreground"> / {int(ctx.company.plan.max_products)}</span> : null}
            </dd>
          </div>
          <div>
            <dt className="text-label">Usuários</dt>
            <dd className="num mt-1 text-[15px] font-semibold text-ink">
              {int(users ?? 0)}
              {ctx.company.plan.max_users ? <span className="font-normal text-muted-foreground"> / {int(ctx.company.plan.max_users)}</span> : null}
            </dd>
          </div>
        </dl>
        <p className="mt-4 border-t border-border pt-3 text-[12.5px] text-muted-foreground">
          A cobrança recorrente online ainda não está ativa. Para contratar ou mudar de plano, fale com o atendimento comercial; a alteração é aplicada pela administração da plataforma.
        </p>
      </Section>
      <div className="grid gap-4 lg:grid-cols-3">
        {(plans ?? []).map((p) => {
          const current = p.id === ctx.company.plan_id;
          return (
            <section key={p.id} className={cn("flex flex-col rounded-lg border bg-surface p-5 shadow-xs", current ? "border-brand" : "border-border")}>
              <div className="flex items-center justify-between">
                <h3 className="text-[15px] font-semibold text-ink">{p.name}</h3>
                {current && <Badge variant="brand">Plano atual</Badge>}
              </div>
              <p className="mt-1 text-[12.5px] text-muted-foreground">{p.description}</p>
              <p className="num mt-4 text-[24px] font-semibold tracking-[-0.02em] text-ink">
                {money(p.price_cents / 100)}
                <span className="text-[13px] font-normal text-muted-foreground"> /mês</span>
              </p>
              <p className="text-[11.5px] text-faint">Preço provisório</p>
              <ul className="mt-4 flex flex-col gap-1.5 border-t border-border pt-4 text-[13px]">
                <li className="text-ink-2">{p.max_products ? `Até ${int(p.max_products)} produtos` : "Produtos ilimitados"}</li>
                <li className="text-ink-2">{p.max_users ? `Até ${int(p.max_users)} usuários` : "Usuários ilimitados"}</li>
                <li className="text-ink-2">Controle de estoque e movimentações</li>
                {Object.entries(FEATURE_LABEL).map(([k, label]) => (
                  <li key={k} className={(p.features as Record<string, boolean>)[k] ? "text-ink-2" : "text-faint line-through"}>
                    {label}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
