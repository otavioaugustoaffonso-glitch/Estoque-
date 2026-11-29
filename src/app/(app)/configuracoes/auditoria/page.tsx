import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { when } from "@/lib/format";
import { Section } from "@/components/app/section";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Auditoria" };

const ENTITY: Record<string, string> = {
  companies: "Empresa",
  company_members: "Usuário da empresa",
  products: "Produto",
  suppliers: "Fornecedor",
  supplier_products: "Preço de fornecedor",
  warehouses: "Depósito",
  categories: "Categoria",
  purchase_orders: "Pedido de compra",
  purchase_requests: "Solicitação de compra",
  stock_levels: "Reserva de estoque",
};
const ACTION: Record<string, string> = { insert: "Criou", update: "Alterou", delete: "Excluiu" };
const PAGE = 100;

function summary(entity: string, action: string, changes: Record<string, unknown> | null) {
  if (!changes) return "";
  if (action === "update") return Object.keys(changes).filter((k) => !["po_sequence"].includes(k)).join(", ");
  const c = changes as Record<string, unknown>;
  return String(c.name ?? (c.number ? `nº ${c.number}` : ""));
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ pagina?: string }> }) {
  const ctx = await requirePermission("viewAudit");
  const page = Math.max(1, Number((await searchParams).pagina) || 1);
  const supabase = await createClient();
  const { data } = await supabase.from("audit_log").select("id, actor_id, action, entity, entity_id, changes, created_at").eq("company_id", ctx.company.id).order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  const ids = [...new Set((data ?? []).map((d) => d.actor_id).filter(Boolean))];
  const { data: people } = ids.length ? await supabase.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  const who = Object.fromEntries((people ?? []).map((p) => [p.id, p.full_name || p.email]));
  return (
    <Section title="Registro de auditoria" description="Alterações em cadastros, configurações e compras. Movimentações de estoque ficam no histórico próprio." flush>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Quando</TableHead>
            <TableHead>Quem</TableHead>
            <TableHead>Ação</TableHead>
            <TableHead>Detalhes</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(data ?? []).map((d) => (
            <TableRow key={d.id}>
              <TableCell className="num whitespace-nowrap text-ink-2">{when(d.created_at)}</TableCell>
              <TableCell className="text-ink-2">{(d.actor_id && who[d.actor_id]) || "Sistema"}</TableCell>
              <TableCell>
                {ACTION[d.action] ?? d.action} {ENTITY[d.entity]?.toLowerCase() ?? d.entity}
              </TableCell>
              <TableCell className="max-w-[420px] truncate text-[12.5px] text-muted-foreground">{summary(d.entity, d.action, d.changes as Record<string, unknown> | null)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {(data ?? []).length === PAGE && (
        <div className="border-t border-border px-4 py-2.5">
          <Button variant="outline" size="xs" asChild>
            <Link href={`?pagina=${page + 1}`}>Mais antigos</Link>
          </Button>
        </div>
      )}
    </Section>
  );
}
