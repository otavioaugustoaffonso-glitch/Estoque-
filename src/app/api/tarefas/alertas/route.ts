import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { STATUS_LABEL, type ForecastStatus } from "@/lib/domain";
import { BRAND } from "@/lib/brand";
import { SITE_URL } from "@/lib/env";

// Tarefa agendada: gera os alertas do dia e envia os e-mails pendentes.
// Protegida por CRON_SECRET (cabeçalho Authorization: Bearer <segredo>).
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  const admin = createAdminClient();
  const { data: companies } = await admin.from("alert_recipients").select("company_id").eq("enabled", true);
  let enqueued = 0;
  for (const cid of [...new Set((companies ?? []).map((c) => c.company_id))]) {
    const { data } = await admin.rpc("enqueue_alert_notifications", { p_company: cid });
    enqueued += Number(data ?? 0);
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.ALERTS_FROM_EMAIL;
  if (!apiKey || !from) return NextResponse.json({ enqueued, sent: 0, note: "Envio de e-mail não configurado; mensagens permanecem na fila." });

  const { data: pending } = await admin.from("notification_outbox").select("id, user_id, level, payload, attempts").eq("status", "pending").eq("channel", "email").lt("attempts", 5).limit(200);
  const userIds = [...new Set((pending ?? []).map((p) => p.user_id))];
  const { data: people } = userIds.length ? await admin.from("profiles").select("id, email").in("id", userIds) : { data: [] };
  const emailOf = Object.fromEntries((people ?? []).map((p) => [p.id, p.email]));
  let sent = 0;
  for (const n of pending ?? []) {
    const p = n.payload as Record<string, unknown>;
    const to = emailOf[n.user_id];
    if (!to) {
      await admin.from("notification_outbox").update({ status: "skipped", last_error: "sem e-mail" }).eq("id", n.id);
      continue;
    }
    const subject = `[${STATUS_LABEL[n.level as ForecastStatus]}] ${p.produto} — comprar até ${p.comprar_ate ?? "hoje"}`;
    const text = [
      `${p.produto} (${p.codigo})`,
      `Disponível: ${p.disponivel} · Consumo médio: ${p.consumo_diario}/dia · Dias até acabar: ${p.dias_ate_acabar ?? "—"}`,
      `Prazo do fornecedor: ${p.prazo_fornecedor} dias · Comprar até: ${p.comprar_ate ?? "—"}`,
      `Quantidade sugerida: ${p.quantidade_sugerida} · Fornecedor sugerido: ${p.fornecedor ?? "—"}`,
      "",
      `Abrir no ${BRAND.name}: ${SITE_URL}/alertas`,
    ].join("\n");
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject, text }),
    });
    if (res.ok) {
      sent++;
      await admin.from("notification_outbox").update({ status: "sent", sent_at: new Date().toISOString(), attempts: n.attempts + 1 }).eq("id", n.id);
    } else {
      await admin.from("notification_outbox").update({ attempts: n.attempts + 1, last_error: `HTTP ${res.status}`, status: n.attempts + 1 >= 5 ? "failed" : "pending" }).eq("id", n.id);
    }
  }
  return NextResponse.json({ enqueued, sent });
}
