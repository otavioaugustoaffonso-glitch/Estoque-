import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/domain";
import { decimal1, formatCnpj, int, money, pct } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/section";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Fornecedores" };

export default async function SuppliersPage({ searchParams }: { searchParams: Promise<{ q?: string; inativos?: string }> }) {
  const ctx = await requireContext();
  const sp = await searchParams;
  const supabase = await createClient();
  let query = supabase.from("suppliers").select("id, name, cnpj, contact_name, phone, email, declared_lead_time_days, active").eq("company_id", ctx.company.id).order("name");
  if (sp.inativos !== "1") query = query.eq("active", true);
  const q = (sp.q ?? "").trim().replace(/[%,()*\\]/g, " ").slice(0, 80);
  if (q) query = query.or(`name.ilike.*${q}*,cnpj.ilike.*${q.replace(/\D/g, "") || q}*,contact_name.ilike.*${q}*`);
  const [{ data: suppliers }, { data: perf }, { data: links }] = await Promise.all([
    query,
    supabase.from("supplier_performance").select("*").eq("company_id", ctx.company.id),
    supabase.from("supplier_products").select("supplier_id").eq("company_id", ctx.company.id),
  ]);
  const perfBy = Object.fromEntries((perf ?? []).map((p) => [p.supplier_id, p]));
  const countBy = (links ?? []).reduce<Record<string, number>>((acc, l) => ((acc[l.supplier_id] = (acc[l.supplier_id] ?? 0) + 1), acc), {});

  return (
    <>
      <PageHeader
        title="Fornecedores"
        description="Prazo real de entrega, pontualidade e histórico de compras de cada fornecedor."
        actions={
          can(ctx.role, "manageSuppliers") && (
            <Button asChild>
              <Link href="/fornecedores/novo">
                <Plus aria-hidden /> Novo fornecedor
              </Link>
            </Button>
          )
        }
      />
      <form className="no-print mb-4 flex flex-col gap-2 sm:flex-row sm:items-center" role="search">
        <Input name="q" defaultValue={sp.q} placeholder="Buscar por nome, CNPJ ou contato" className="sm:max-w-sm" aria-label="Buscar fornecedores" />
        <label className="flex h-9 items-center gap-2 px-1 text-[13px] text-ink-2">
          <input type="checkbox" name="inativos" value="1" defaultChecked={sp.inativos === "1"} className="size-4 accent-[var(--lt-brand)]" />
          Incluir inativos
        </label>
        <Button type="submit" variant="secondary">
          Filtrar
        </Button>
      </form>
      <Section flush>
        {(suppliers ?? []).length === 0 ? (
          <EmptyState
            title={q ? "Nenhum fornecedor encontrado" : "Nenhum fornecedor cadastrado"}
            description="Cadastre fornecedores e vincule-os aos produtos com preço e prazo."
            action={
              can(ctx.role, "manageSuppliers") && !q && (
                <Button asChild>
                  <Link href="/fornecedores/novo">Novo fornecedor</Link>
                </Button>
              )
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Fornecedor</TableHead>
                <TableHead className="text-right">Produtos</TableHead>
                <TableHead className="text-right">Prazo informado</TableHead>
                <TableHead className="text-right">Prazo real</TableHead>
                <TableHead className="text-right">No prazo</TableHead>
                <TableHead className="text-right">Pedidos abertos</TableHead>
                <TableHead className="text-right">Total comprado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(suppliers ?? []).map((s) => {
                const p = perfBy[s.id];
                const real = p?.avg_real_lead_days != null ? Number(p.avg_real_lead_days) : null;
                const declared = s.declared_lead_time_days != null ? Number(s.declared_lead_time_days) : null;
                const slower = real !== null && declared !== null && real > declared * 1.15;
                return (
                  <TableRow key={s.id} className={!s.active ? "opacity-60" : undefined}>
                    <TableCell>
                      <Link href={`/fornecedores/${s.id}`} className="font-medium text-ink hover:underline">
                        {s.name}
                      </Link>
                      {!s.active && (
                        <Badge variant="neutral" className="ml-2">
                          Inativo
                        </Badge>
                      )}
                      <div className="num text-[12px] text-muted-foreground">{[formatCnpj(s.cnpj), s.contact_name].filter((x) => x && x !== "—").join(" · ") || "—"}</div>
                    </TableCell>
                    <TableCell className="num text-right">{int(countBy[s.id] ?? 0)}</TableCell>
                    <TableCell className="num text-right text-ink-2">{declared !== null ? `${decimal1(declared)} d` : "—"}</TableCell>
                    <TableCell className={`num text-right ${slower ? "font-medium text-urgent" : ""}`}>
                      {real !== null ? `${decimal1(real)} d` : <span className="text-muted-foreground">sem entregas</span>}
                    </TableCell>
                    <TableCell className="num text-right">{p?.deliveries > 0 ? pct(Number(p.reliability)) : "—"}</TableCell>
                    <TableCell className="num text-right">
                      {int(p?.open_orders ?? 0)}
                      {p?.late_open_orders > 0 && <span className="ml-1 text-critical">({p.late_open_orders} atrasado{p.late_open_orders > 1 ? "s" : ""})</span>}
                    </TableCell>
                    <TableCell className="num text-right">{money(Number(p?.purchased_amount ?? 0))}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Section>
    </>
  );
}
