import type { Metadata } from "next";
import { requirePermission } from "@/lib/session";
import { getWarehouses } from "@/lib/queries";
import { Section } from "@/components/app/section";
import { Badge } from "@/components/ui/badge";
import { ConfirmButton } from "@/components/app/confirm-button";
import { setWarehouseActiveAction } from "@/app/actions/settings";
import { NewWarehouseDialog } from "./new-warehouse";

export const metadata: Metadata = { title: "Depósitos" };

export default async function WarehousesPage() {
  const ctx = await requirePermission("manageCatalog");
  const list = await getWarehouses(ctx.company.id);
  const multi = ctx.company.plan.features.multi_warehouse;
  return (
    <Section
      title="Depósitos"
      description={multi ? "Locais de armazenagem. Transferências movem saldo entre eles." : "O plano Básico inclui um depósito. Vários depósitos a partir do plano Profissional."}
      flush
      actions={multi && <NewWarehouseDialog />}
    >
      <ul>
        {list.map((w) => (
          <li key={w.id} className={`flex items-center justify-between gap-3 border-b border-border px-4 py-3 last:border-0 ${!w.active ? "opacity-60" : ""}`}>
            <div className="text-[13px]">
              <span className="font-medium text-ink">{w.name}</span> <span className="num text-muted-foreground">{w.code}</span>
              {w.is_default && (
                <Badge variant="brand" className="ml-2">
                  Principal
                </Badge>
              )}
              {!w.active && (
                <Badge variant="neutral" className="ml-2">
                  Inativo
                </Badge>
              )}
            </div>
            {!w.is_default && (
              <ConfirmButton
                action={setWarehouseActiveAction.bind(null, w.id, !w.active)}
                title={w.active ? "Desativar depósito?" : "Reativar depósito?"}
                description={w.active ? "Só é possível desativar depósitos sem saldo." : "O depósito volta a receber movimentações."}
                confirmLabel={w.active ? "Desativar" : "Reativar"}
                variant="ghost"
                size="xs"
              >
                {w.active ? "Desativar" : "Reativar"}
              </ConfirmButton>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}
