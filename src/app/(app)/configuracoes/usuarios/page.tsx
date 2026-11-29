import type { Metadata } from "next";
import { requirePermission } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ROLE_DESCRIPTION, ROLE_LABEL, type MemberRole } from "@/lib/domain";
import { int, when } from "@/lib/format";
import { Section } from "@/components/app/section";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AddMemberDialog, MemberControls } from "./member-controls";

export const metadata: Metadata = { title: "Usuários" };

export default async function UsersPage() {
  const ctx = await requirePermission("manageCompany");
  const supabase = await createClient();
  const { data: members } = await supabase.from("company_members").select("user_id, role, active, created_at").eq("company_id", ctx.company.id).order("created_at");
  const ids = (members ?? []).map((m) => m.user_id);
  const { data: people } = ids.length ? await supabase.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  const byId = Object.fromEntries((people ?? []).map((p) => [p.id, p]));
  const activeCount = (members ?? []).filter((m) => m.active).length;
  const max = ctx.company.plan.max_users;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
      <Section
        title="Usuários da empresa"
        description={`${int(activeCount)} ativo(s)${max ? ` de ${int(max)} do plano ${ctx.company.plan.name}` : ""}`}
        flush
        actions={<AddMemberDialog disabled={!!max && activeCount >= max} />}
      >
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Pessoa</TableHead>
              <TableHead>Perfil</TableHead>
              <TableHead>Desde</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(members ?? []).map((m) => {
              const p = byId[m.user_id];
              const self = m.user_id === ctx.user.id;
              return (
                <TableRow key={m.user_id} className={!m.active ? "opacity-60" : undefined}>
                  <TableCell>
                    <div className="font-medium text-ink">
                      {p?.full_name || "Sem nome"}
                      {self && <span className="ml-1.5 text-[12px] font-normal text-muted-foreground">(você)</span>}
                      {!m.active && (
                        <Badge variant="neutral" className="ml-2">
                          Desativado
                        </Badge>
                      )}
                    </div>
                    <div className="text-[12px] text-muted-foreground">{p?.email}</div>
                  </TableCell>
                  <TableCell className="text-ink-2">{ROLE_LABEL[m.role as MemberRole]}</TableCell>
                  <TableCell className="num text-ink-2">{when(m.created_at)}</TableCell>
                  <TableCell className="text-right">{!self && <MemberControls userId={m.user_id} role={m.role as MemberRole} active={m.active} name={p?.full_name || p?.email || "usuário"} />}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Section>
      <Section title="Perfis de acesso">
        <dl className="flex flex-col gap-3 text-[13px]">
          {(Object.keys(ROLE_LABEL) as MemberRole[]).map((r) => (
            <div key={r}>
              <dt className="font-medium text-ink">{ROLE_LABEL[r]}</dt>
              <dd className="text-muted-foreground">{ROLE_DESCRIPTION[r]}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </div>
  );
}
