import type { Metadata } from "next";
import Link from "next/link";
import { requirePlatformAdmin } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { SUBSCRIPTION_LABEL, type SubscriptionStatus } from "@/lib/domain";
import { formatCnpj, int, money, when } from "@/lib/format";
import { Logo } from "@/components/app/logo";
import { MetricStrip } from "@/components/app/metric-strip";
import { Section } from "@/components/app/section";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SubscriptionDialog } from "./subscription-dialog";

export const metadata: Metadata = { title: "Administração da plataforma" };

type Row = { id: string; name: string; cnpj: string | null; plan_id: string; plan_name: string; subscription_status: SubscriptionStatus; trial_ends_at: string | null; is_demo: boolean; created_at: string; users: number; products: number; movements_30d: number; purchase_orders_30d: number; last_activity_at: string | null };

const VARIANT: Record<SubscriptionStatus, "normal" | "info" | "attention" | "neutral"> = { active: "normal", trialing: "info", past_due: "attention", canceled: "neutral" };

export default async function PlatformPage() {
  await requirePlatformAdmin();
  const supabase = await createClient();
  const [{ data: summary }, { data: companies }] = await Promise.all([supabase.rpc("platform_summary"), supabase.rpc("platform_companies")]);
  const s = (summary ?? {}) as Record<string, number>;
  const rows = (companies ?? []) as Row[];
  return (
    <div className="min-h-dvh">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-[1360px] items-center justify-between px-4 lg:px-8">
          <div className="flex items-center gap-3">
            <Logo />
            <Badge variant="outline">Plataforma</Badge>
          </div>
          <Link href="/painel" className="text-[13px] text-muted-foreground hover:text-ink">
            Voltar ao sistema
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-[1360px] px-4 py-8 lg:px-8">
        <h1 className="mb-1 text-[22px] font-semibold tracking-[-0.015em] text-ink">Administração da plataforma</h1>
        <p className="mb-6 text-[13.5px] text-muted-foreground">Empresas, assinaturas e uso. Dados operacionais das empresas não são exibidos aqui.</p>
        <MetricStrip
          className="mb-6"
          metrics={[
            { label: "Empresas", value: int(s.companies ?? 0), hint: "sem demonstração" },
            { label: "Assinaturas ativas", value: int(s.active ?? 0), tone: "normal" },
            { label: "Em avaliação", value: int(s.trialing ?? 0) },
            { label: "Pagamento pendente", value: int(s.past_due ?? 0), tone: s.past_due ? "attention" : "default" },
            { label: "Canceladas", value: int(s.canceled ?? 0) },
            { label: "Receita mensal (MRR)", value: money((s.mrr_cents ?? 0) / 100), hint: `${int(s.users ?? 0)} usuários · ${int(s.products ?? 0)} produtos` },
          ]}
        />
        <Section title="Empresas" flush>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Empresa</TableHead>
                <TableHead>Plano</TableHead>
                <TableHead>Assinatura</TableHead>
                <TableHead className="text-right">Usuários</TableHead>
                <TableHead className="text-right">Produtos</TableHead>
                <TableHead className="text-right">Movim. 30d</TableHead>
                <TableHead className="text-right">Pedidos 30d</TableHead>
                <TableHead>Última atividade</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <div className="font-medium text-ink">
                      {c.name}
                      {c.is_demo && (
                        <Badge variant="outline" className="ml-2">
                          Demo
                        </Badge>
                      )}
                    </div>
                    <div className="num text-[12px] text-muted-foreground">
                      {c.cnpj ? formatCnpj(c.cnpj) : "sem CNPJ"} · desde {when(c.created_at)}
                    </div>
                  </TableCell>
                  <TableCell>{c.plan_name}</TableCell>
                  <TableCell>
                    <Badge variant={VARIANT[c.subscription_status]}>{SUBSCRIPTION_LABEL[c.subscription_status]}</Badge>
                    {c.subscription_status === "trialing" && c.trial_ends_at && <div className="text-[11.5px] text-muted-foreground">até {when(c.trial_ends_at)}</div>}
                  </TableCell>
                  <TableCell className="num text-right">{int(c.users)}</TableCell>
                  <TableCell className="num text-right">{int(c.products)}</TableCell>
                  <TableCell className="num text-right">{int(c.movements_30d)}</TableCell>
                  <TableCell className="num text-right">{int(c.purchase_orders_30d)}</TableCell>
                  <TableCell className="num text-ink-2">{c.last_activity_at ? when(c.last_activity_at) : "—"}</TableCell>
                  <TableCell className="text-right">
                    <SubscriptionDialog companyId={c.id} name={c.name} plan={c.plan_id} status={c.subscription_status} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      </main>
    </div>
  );
}
