import type { Metadata } from "next";
import Link from "next/link";
import { Download, Plus, Upload } from "lucide-react";
import { requireContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { getCategories } from "@/lib/queries";
import { can, normalizeForecast, STATUS_LABEL, type ForecastStatus } from "@/lib/domain";
import { decimal1, int, money, qty } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/section";
import { StatusBadge } from "@/components/app/status-badge";
import { CoverageBar } from "@/components/app/coverage-bar";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Produtos" };
const PAGE = 50;

type SP = { q?: string; categoria?: string; situacao?: string; arquivados?: string; pagina?: string; excluido?: string };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await requireContext();
  const sp = await searchParams;
  const supabase = await createClient();
  const categories = await getCategories(ctx.company.id);
  const page = Math.max(1, Number(sp.pagina ?? 1) || 1);
  const q = (sp.q ?? "").trim().slice(0, 80);

  let query = supabase.from("product_forecast").select("*", { count: "exact" }).eq("company_id", ctx.company.id);
  if (sp.arquivados !== "1") query = query.eq("active", true);
  if (sp.categoria) query = query.eq("category_id", sp.categoria);
  if (sp.situacao && sp.situacao in STATUS_LABEL) query = query.eq("status", sp.situacao);
  if (q) {
    const safe = q.replace(/[%,()*\\]/g, " ");
    query = query.or(`name.ilike.*${safe}*,internal_code.ilike.*${safe}*,sku.ilike.*${safe}*,barcode.eq.${safe}`);
  }
  const { data, count } = await query
    .order("status_rank")
    .order("name")
    .range((page - 1) * PAGE, page * PAGE - 1);
  const rows = (data ?? []).map(normalizeForecast);
  const catName = Object.fromEntries(categories.map((c) => [c.id, c.name]));
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const qs = (p: number) => {
    const u = new URLSearchParams(Object.entries({ ...sp, excluido: undefined, pagina: String(p) }).filter(([, v]) => v) as [string, string][]);
    return `?${u.toString()}`;
  };
  const exportQs = new URLSearchParams(Object.entries({ q: sp.q, categoria: sp.categoria, situacao: sp.situacao, arquivados: sp.arquivados }).filter(([, v]) => v) as [string, string][]);

  return (
    <>
      <PageHeader
        title="Produtos"
        description="Saldo, consumo e situação de reposição de cada item."
        actions={
          <>
            <Button variant="outline" asChild>
              <a href={`/api/exportar/produtos?${exportQs.toString()}`}>
                <Download aria-hidden /> Exportar
              </a>
            </Button>
            {can(ctx.role, "manageCatalog") && (
              <>
                <Button variant="outline" asChild>
                  <Link href="/produtos/importar">
                    <Upload aria-hidden /> Importar
                  </Link>
                </Button>
                <Button asChild>
                  <Link href="/produtos/novo">
                    <Plus aria-hidden /> Novo produto
                  </Link>
                </Button>
              </>
            )}
          </>
        }
      />

      {sp.excluido && (
        <div className="mb-4 rounded-md border border-border bg-normal-bg px-3 py-2 text-[13px] text-normal" role="status">
          Produto excluído.
        </div>
      )}
      <form className="no-print mb-4 flex flex-col gap-2 md:flex-row md:items-center" role="search">
        <Input name="q" defaultValue={q} placeholder="Buscar por nome, código, SKU ou código de barras" className="md:max-w-sm" aria-label="Buscar produtos" />
        <NativeSelect name="categoria" defaultValue={sp.categoria ?? ""} wrapperClassName="md:w-48" aria-label="Categoria">
          <option value="">Todas as categorias</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="situacao" defaultValue={sp.situacao ?? ""} wrapperClassName="md:w-44" aria-label="Situação">
          <option value="">Todas as situações</option>
          {(["critical", "urgent", "attention", "normal"] as ForecastStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </NativeSelect>
        <label className="flex h-9 items-center gap-2 px-1 text-[13px] text-ink-2">
          <input type="checkbox" name="arquivados" value="1" defaultChecked={sp.arquivados === "1"} className="size-4 accent-[var(--lt-brand)]" />
          Incluir arquivados
        </label>
        <Button type="submit" variant="secondary">
          Filtrar
        </Button>
        {(q || sp.categoria || sp.situacao || sp.arquivados) && (
          <Button variant="ghost" asChild>
            <Link href="/produtos">Limpar</Link>
          </Button>
        )}
      </form>

      <Section flush>
        {rows.length === 0 ? (
          <EmptyState
            title={q || sp.categoria || sp.situacao ? "Nenhum produto encontrado" : "Nenhum produto cadastrado"}
            description={q || sp.categoria || sp.situacao ? "Revise os filtros da busca." : "Cadastre manualmente ou importe uma planilha Excel/CSV."}
            action={
              can(ctx.role, "manageCatalog") &&
              !q && (
                <div className="flex gap-2">
                  <Button variant="outline" asChild>
                    <Link href="/produtos/importar">Importar planilha</Link>
                  </Button>
                  <Button asChild>
                    <Link href="/produtos/novo">Novo produto</Link>
                  </Button>
                </div>
              )
            }
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Produto</TableHead>
                    <TableHead>Categoria</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead className="text-right">Disponível</TableHead>
                    <TableHead className="text-right">Ponto de reposição</TableHead>
                    <TableHead className="text-right">Consumo/dia</TableHead>
                    <TableHead>Cobertura</TableHead>
                    <TableHead className="text-right">Valor em estoque</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.product_id} className={!r.active ? "opacity-60" : undefined}>
                      <TableCell className="max-w-[280px]">
                        <Link href={`/produtos/${r.product_id}`} className="block truncate font-medium text-ink hover:underline">
                          {r.name}
                        </Link>
                        <span className="num text-[12px] text-muted-foreground">
                          {r.internal_code}
                          {r.sku ? ` · ${r.sku}` : ""}
                        </span>
                      </TableCell>
                      <TableCell className="text-ink-2">{r.category_id ? catName[r.category_id] : <span className="text-muted-foreground">—</span>}</TableCell>
                      <TableCell>
                        <StatusBadge status={r.status} />
                      </TableCell>
                      <TableCell className="num text-right">
                        {qty(r.available)} <span className="text-muted-foreground">{r.unit}</span>
                      </TableCell>
                      <TableCell className="num text-right text-ink-2">{qty(Math.ceil(r.reorder_point))}</TableCell>
                      <TableCell className="num text-right text-ink-2">{decimal1(r.daily_consumption)}</TableCell>
                      <TableCell>
                        <CoverageBar daysLeft={r.days_until_stockout} leadTime={r.lead_time_days} status={r.status} />
                      </TableCell>
                      <TableCell className="num text-right">{money(r.stock_value)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <ul className="md:hidden">
              {rows.map((r) => (
                <li key={r.product_id} className="border-b border-border last:border-0">
                  <Link href={`/produtos/${r.product_id}`} className="flex items-center justify-between gap-3 px-4 py-3 active:bg-surface-2">
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-medium text-ink">{r.name}</div>
                      <div className="num text-[12px] text-muted-foreground">
                        {r.internal_code} · {qty(r.available)} {r.unit}
                      </div>
                    </div>
                    <StatusBadge status={r.status} />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        {total > 0 && (
          <div className="flex items-center justify-between border-t border-border px-4 py-2.5 text-[12.5px] text-muted-foreground">
            <span className="num">
              {int((page - 1) * PAGE + 1)}–{int(Math.min(page * PAGE, total))} de {int(total)}
            </span>
            {pages > 1 && (
              <div className="flex gap-1.5">
                <Button variant="outline" size="xs" asChild disabled={page <= 1}>
                  <Link href={qs(page - 1)} aria-disabled={page <= 1} className={page <= 1 ? "pointer-events-none opacity-50" : ""}>
                    Anterior
                  </Link>
                </Button>
                <Button variant="outline" size="xs" asChild>
                  <Link href={qs(page + 1)} aria-disabled={page >= pages} className={page >= pages ? "pointer-events-none opacity-50" : ""}>
                    Próxima
                  </Link>
                </Button>
              </div>
            )}
          </div>
        )}
      </Section>
    </>
  );
}
