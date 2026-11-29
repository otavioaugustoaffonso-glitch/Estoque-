import type { Metadata } from "next";
import Link from "next/link";
import { Download, Plus } from "lucide-react";
import { requireContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { MOVEMENT_LABEL, type MovementType } from "@/lib/domain";
import { int, money, qty, when } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/section";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { movementQuery, type MovementFilters } from "@/lib/movement-query";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Movimentações" };
const PAGE = 50;
type SP = MovementFilters & { pagina?: string };

export default async function MovementsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await requireContext();
  const sp = await searchParams;
  const supabase = await createClient();
  const page = Math.max(1, Number(sp.pagina ?? 1) || 1);
  const { data, count } = await movementQuery(supabase, ctx.company.id, sp).range((page - 1) * PAGE, page * PAGE - 1);
  const rows = data ?? [];
  const ids = [...new Set(rows.map((r) => r.created_by).filter(Boolean))];
  const { data: people } = ids.length ? await supabase.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  const who = Object.fromEntries((people ?? []).map((p) => [p.id, p.full_name || p.email]));
  const productName = sp.produto ? (rows[0]?.product as unknown as { name: string } | undefined)?.name : undefined;
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const params = (extra: Record<string, string>) =>
    new URLSearchParams(Object.entries({ ...sp, ...extra }).filter(([, v]) => v) as [string, string][]).toString();

  return (
    <>
      <PageHeader
        title="Movimentações"
        description="Histórico auditável de entradas, saídas, ajustes e transferências. Registros não podem ser editados nem excluídos."
        actions={
          <>
            <Button variant="outline" asChild>
              <a href={`/api/exportar/movimentacoes?${params({ pagina: "" })}`}>
                <Download aria-hidden /> Exportar
              </a>
            </Button>
            <Button asChild>
              <Link href="/movimentacoes/nova">
                <Plus aria-hidden /> Registrar
              </Link>
            </Button>
          </>
        }
      />
      <form className="no-print mb-4 flex flex-col gap-2 md:flex-row md:items-end">
        {sp.produto && <input type="hidden" name="produto" value={sp.produto} />}
        <label className="flex flex-col gap-1 text-[12px] text-muted-foreground">
          Tipo
          <NativeSelect name="tipo" defaultValue={sp.tipo ?? ""} wrapperClassName="md:w-56">
            <option value="">Todos os tipos</option>
            {(Object.keys(MOVEMENT_LABEL) as MovementType[]).map((t) => (
              <option key={t} value={t}>
                {MOVEMENT_LABEL[t]}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-muted-foreground">
          De
          <Input type="date" name="de" defaultValue={sp.de} className="md:w-40" />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-muted-foreground">
          Até
          <Input type="date" name="ate" defaultValue={sp.ate} className="md:w-40" />
        </label>
        <Button type="submit" variant="secondary">
          Filtrar
        </Button>
        {(sp.tipo || sp.de || sp.ate || sp.produto) && (
          <Button variant="ghost" asChild>
            <Link href="/movimentacoes">Limpar</Link>
          </Button>
        )}
      </form>
      {sp.produto && productName && (
        <p className="mb-3 text-[13px] text-ink-2">
          Produto: <Link href={`/produtos/${sp.produto}`} className="font-medium text-ink hover:underline">{productName}</Link>
        </p>
      )}
      <Section flush>
        {rows.length === 0 ? (
          <EmptyState title="Nenhuma movimentação encontrada" description="Ajuste os filtros ou registre uma nova movimentação." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Data e hora</TableHead>
                <TableHead>Produto</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Depósito</TableHead>
                <TableHead className="text-right">Quantidade</TableHead>
                <TableHead className="text-right">Saldo</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead>Responsável</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((m) => {
                const p = m.product as unknown as { id: string; name: string; internal_code: string; unit: string };
                const qn = Number(m.quantity);
                return (
                  <TableRow key={m.id}>
                    <TableCell className="num whitespace-nowrap text-ink-2">{when(m.created_at)}</TableCell>
                    <TableCell className="max-w-[240px]">
                      <Link href={`/produtos/${p.id}`} className="block truncate font-medium text-ink hover:underline">
                        {p.name}
                      </Link>
                      <span className="num text-[12px] text-muted-foreground">{p.internal_code}</span>
                    </TableCell>
                    <TableCell>
                      {MOVEMENT_LABEL[m.type as MovementType]}
                      {m.reason && <div className="max-w-[220px] truncate text-[11.5px] text-muted-foreground" title={m.reason}>{m.reason}</div>}
                    </TableCell>
                    <TableCell className="text-ink-2">{(m.warehouse as unknown as { name: string })?.name}</TableCell>
                    <TableCell className={`num text-right font-medium ${qn > 0 ? "text-normal" : "text-ink"}`}>
                      {qn > 0 ? "+" : ""}
                      {qty(qn)} <span className="font-normal text-muted-foreground">{p.unit}</span>
                    </TableCell>
                    <TableCell className="num text-right text-ink-2">{qty(Number(m.balance_after))}</TableCell>
                    <TableCell className="num text-right text-ink-2">{m.unit_cost != null ? money(Math.abs(qn) * Number(m.unit_cost)) : "—"}</TableCell>
                    <TableCell className="text-ink-2">{(m.created_by && who[m.created_by]) || "Sistema"}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
        {total > 0 && (
          <div className="flex items-center justify-between border-t border-border px-4 py-2.5 text-[12.5px] text-muted-foreground">
            <span className="num">
              {int((page - 1) * PAGE + 1)}–{int(Math.min(page * PAGE, total))} de {int(total)}
            </span>
            {pages > 1 && (
              <div className="flex gap-1.5">
                <Button variant="outline" size="xs" asChild>
                  <Link href={`?${params({ pagina: String(page - 1) })}`} className={page <= 1 ? "pointer-events-none opacity-50" : ""} aria-disabled={page <= 1}>
                    Anterior
                  </Link>
                </Button>
                <Button variant="outline" size="xs" asChild>
                  <Link href={`?${params({ pagina: String(page + 1) })}`} className={page >= pages ? "pointer-events-none opacity-50" : ""} aria-disabled={page >= pages}>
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
