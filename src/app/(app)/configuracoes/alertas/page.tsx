import type { Metadata } from "next";
import { requirePermission } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { STATUS_HINT, STATUS_LABEL } from "@/lib/domain";
import { int, when } from "@/lib/format";
import { Section } from "@/components/app/section";
import { RecipientToggle } from "./recipient-toggle";

export const metadata: Metadata = { title: "Notificações" };

const LEVELS = ["critical", "urgent", "attention"] as const;

export default async function AlertSettingsPage() {
  const ctx = await requirePermission("manageCompany");
  const supabase = await createClient();
  const [{ data: members }, { data: recipients }, { data: outbox }] = await Promise.all([
    supabase.from("company_members").select("user_id, role").eq("company_id", ctx.company.id).eq("active", true),
    supabase.from("alert_recipients").select("user_id, level, channel, enabled").eq("company_id", ctx.company.id),
    supabase.from("notification_outbox").select("status, channel, created_at").eq("company_id", ctx.company.id).order("created_at", { ascending: false }).limit(200),
  ]);
  const ids = (members ?? []).map((m) => m.user_id);
  const { data: people } = ids.length ? await supabase.from("profiles").select("id, full_name, email, phone").in("id", ids) : { data: [] };
  const on = new Set((recipients ?? []).filter((r) => r.enabled).map((r) => `${r.user_id}:${r.level}:${r.channel}`));
  const emailReady = !!process.env.RESEND_API_KEY && !!process.env.ALERTS_FROM_EMAIL;
  const pending = (outbox ?? []).filter((o) => o.status === "pending").length;
  const sent = (outbox ?? []).filter((o) => o.status === "sent").length;

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-lg border border-border bg-surface px-4 py-3 text-[13px] text-ink-2 shadow-xs">
        <p>
          <strong className="font-semibold text-ink">E-mail:</strong> {emailReady ? "provedor configurado — os alertas são enviados uma vez por dia por produto e nível." : "provedor de envio ainda não configurado. Os alertas ficam registrados na fila e são enviados assim que o envio for configurado (veja a documentação)."}
        </p>
        <p className="mt-1">
          <strong className="font-semibold text-ink">WhatsApp:</strong> preparado, aguardando contratação de um provedor (API oficial do WhatsApp Business). Nenhuma mensagem é enviada por enquanto.
        </p>
        <p className="mt-1 text-muted-foreground">
          Fila: {int(pending)} pendente(s), {int(sent)} enviada(s){outbox?.[0] ? ` · última geração ${when(outbox[0].created_at)}` : ""}.
        </p>
      </div>
      <Section title="Quem recebe cada alerta" flush>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-border bg-surface-2/60 text-left text-[11.5px] tracking-[0.02em] text-muted-foreground uppercase">
                <th className="px-4 py-2 font-medium">Pessoa</th>
                {LEVELS.map((l) => (
                  <th key={l} className="px-3 py-2 text-center font-medium" title={STATUS_HINT[l]}>
                    {STATUS_LABEL[l]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(people ?? []).map((p) => (
                <tr key={p.id} className="border-b border-border last:border-0">
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-ink">{p.full_name || p.email}</div>
                    <div className="text-[12px] text-muted-foreground">{p.email}</div>
                  </td>
                  {LEVELS.map((l) => (
                    <td key={l} className="px-3 py-2.5 text-center">
                      <div className="inline-flex flex-col items-start gap-1">
                        <RecipientToggle userId={p.id} level={l} channel="email" checked={on.has(`${p.id}:${l}:email`)} label="E-mail" />
                        <RecipientToggle userId={p.id} level={l} channel="whatsapp" checked={on.has(`${p.id}:${l}:whatsapp`)} label="WhatsApp" disabled={!p.phone} hint={!p.phone ? "Cadastre o telefone em Minha conta" : undefined} />
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}
