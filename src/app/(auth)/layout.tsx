import Link from "next/link";
import { Logo } from "@/components/app/logo";
import { CoverageBar } from "@/components/app/coverage-bar";
import { BRAND } from "@/lib/brand";
import { SUPABASE_MISSING } from "@/lib/env";

const EXAMPLE = [
  { name: "Filtro de óleo", days: 4, lead: 7, status: "critical" as const, note: "Acaba antes da entrega" },
  { name: "Correia dentada", days: 9, lead: 8, status: "urgent" as const, note: "Comprar hoje" },
  { name: "Fluido de freio", days: 16, lead: 10, status: "attention" as const, note: "Comprar em 6 dias" },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex flex-col px-6 py-6 sm:px-10">
        <Link href="/" aria-label={BRAND.name}>
          <Logo />
        </Link>
        <div className="flex flex-1 items-center py-10">
          <div className="mx-auto w-full max-w-[380px]">
            {SUPABASE_MISSING ? (
              <div role="status">
                <h1 className="text-[22px] font-semibold tracking-[-0.015em] text-ink">Sistema em configuração</h1>
                <p className="mt-2 text-[13.5px] text-muted-foreground">
                  O banco de dados ainda não foi conectado a este endereço. O acesso será liberado assim que a configuração for concluída.
                </p>
              </div>
            ) : (
              children
            )}
          </div>
        </div>
        <p className="text-[12px] text-faint">
          © {new Date().getFullYear()} {BRAND.name} ·{" "}
          <Link href="/privacidade" className="hover:text-ink">
            Privacidade
          </Link>
        </p>
      </div>
      <aside className="hidden flex-col justify-center border-l border-border bg-surface-2 px-14 lg:flex">
        <div className="max-w-[460px]">
          <p className="text-label">Previsão de reposição</p>
          <h2 className="mt-3 text-[26px] leading-[1.2] font-semibold tracking-[-0.02em] text-ink">
            Saiba o que comprar, quanto e quando — antes de faltar.
          </h2>
          <p className="mt-3 text-[14px] leading-relaxed text-ink-2">
            O {BRAND.name} acompanha o consumo de cada produto, considera o prazo real de cada fornecedor e os pedidos já
            encomendados, e avisa no momento certo de comprar.
          </p>
          <div className="mt-8 rounded-lg border border-border bg-surface shadow-xs">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <span className="text-[12.5px] font-semibold text-ink">Fila de reposição</span>
              <span className="text-[11.5px] text-muted-foreground">Exemplo ilustrativo</span>
            </div>
            {EXAMPLE.map((e) => (
              <div key={e.name} className="flex items-center justify-between gap-4 border-b border-border px-4 py-3 last:border-0">
                <div>
                  <div className="text-[13px] font-medium text-ink">{e.name}</div>
                  <div className="text-[12px] text-muted-foreground">{e.note}</div>
                </div>
                <CoverageBar daysLeft={e.days} leadTime={e.lead} status={e.status} />
              </div>
            ))}
          </div>
          <p className="mt-3 text-[12px] text-muted-foreground">A marca vertical indica o prazo de entrega do fornecedor.</p>
        </div>
      </aside>
    </div>
  );
}
