"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ForecastRow } from "@/lib/domain";
import { money } from "@/lib/format";
import { ReplenishmentTable } from "@/components/app/replenishment-table";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { createOrdersFromRecommendationsAction } from "@/app/actions/purchasing";

export function AlertQueue({
  rows,
  canOrder,
  showSupplier,
  warehouses,
}: {
  rows: ForecastRow[];
  canOrder: boolean;
  showSupplier: boolean;
  warehouses: { id: string; name: string; is_default: boolean }[];
}) {
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [warehouse, setWarehouse] = React.useState(warehouses.find((w) => w.is_default)?.id ?? warehouses[0]?.id ?? "");
  const [pending, start] = React.useTransition();
  const router = useRouter();
  const orderable = rows.filter((r) => r.recommended_qty > 0);
  const total = rows.filter((r) => selected.has(r.product_id)).reduce((s, r) => s + r.recommended_qty * (r.suggested_unit_price ?? r.unit_cost), 0);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <>
      {canOrder && (
        <div className="flex flex-col gap-2 border-b border-border px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 text-[13px] text-ink-2">
            <button
              type="button"
              className="font-medium text-brand hover:underline"
              onClick={() => setSelected(selected.size === orderable.length ? new Set() : new Set(orderable.map((r) => r.product_id)))}
            >
              {selected.size === orderable.length && orderable.length > 0 ? "Limpar seleção" : "Selecionar todos com sugestão"}
            </button>
            {selected.size > 0 && (
              <span className="num">
                {selected.size} selecionado(s) · {money(total)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {warehouses.length > 1 && (
              <NativeSelect value={warehouse} onChange={(e) => setWarehouse(e.target.value)} aria-label="Depósito de entrega" className="h-8 text-[12.5px]">
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    Entregar em: {w.name}
                  </option>
                ))}
              </NativeSelect>
            )}
            <Button
              size="sm"
              disabled={selected.size === 0 || pending}
              onClick={() =>
                start(async () => {
                  const r = await createOrdersFromRecommendationsAction([...selected], warehouse);
                  if (r.ok) {
                    toast.success(r.message);
                    setSelected(new Set());
                    router.push("/compras");
                  } else toast.error(r.error);
                })
              }
            >
              {pending ? "Gerando…" : "Gerar pedidos de compra"}
            </Button>
          </div>
        </div>
      )}
      <ReplenishmentTable rows={rows} showSupplier={showSupplier} selected={canOrder ? selected : undefined} onToggle={canOrder ? toggle : undefined} />
      {canOrder && <p className="border-t border-border px-4 py-2.5 text-[12px] text-muted-foreground">Um pedido é criado para cada fornecedor sugerido. Quantidades e preços são recalculados no servidor no momento da criação.</p>}
    </>
  );
}
