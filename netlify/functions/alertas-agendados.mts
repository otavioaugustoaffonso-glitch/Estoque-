// Função agendada da Netlify: chama a tarefa de alertas do app a cada hora.
// Requer as variáveis CRON_SECRET (igual à do site) e URL (fornecida pela Netlify).
import type { Config } from "@netlify/functions";

const handler = async () => {
  const base = process.env.URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) {
    console.log("Alertas: CRON_SECRET ou URL ausente; nada a fazer.");
    return;
  }
  const res = await fetch(`${base}/api/tarefas/alertas`, { method: "POST", headers: { Authorization: `Bearer ${secret}` } });
  console.log("Alertas:", res.status, await res.text());
};

export default handler;
export const config: Config = { schedule: "@hourly" };
