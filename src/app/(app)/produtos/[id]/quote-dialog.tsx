"use client";
import { ActionDialog } from "@/components/app/action-dialog";
import { Field } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { recordQuoteAction } from "@/app/actions/products";

export function QuoteDialog({ productId, suppliers, linked }: { productId: string; suppliers: { id: string; name: string }[]; linked: string[] }) {
  return (
    <ActionDialog
      trigger={<Button size="sm" variant="outline">Registrar cotação</Button>}
      title="Registrar cotação"
      description="Vincula o fornecedor ao produto ou atualiza o preço e o prazo informados. O histórico de preços é mantido."
      action={recordQuoteAction}
      hidden={{ product_id: productId }}
      submitLabel="Registrar"
    >
      {suppliers.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Cadastre um fornecedor antes de registrar cotações.</p>
      ) : (
        <>
          <Field label="Fornecedor" htmlFor="q_supplier" required>
            <NativeSelect id="q_supplier" name="supplier_id" required defaultValue="">
              <option value="" disabled>
                Selecione
              </option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {linked.includes(s.id) ? " (vinculado)" : ""}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Preço unitário (R$)" htmlFor="q_price" required>
              <Input id="q_price" name="unit_price" inputMode="decimal" required />
            </Field>
            <Field label="Prazo informado (dias)" htmlFor="q_lead">
              <Input id="q_lead" name="lead_time_days" inputMode="decimal" />
            </Field>
          </div>
          <Field label="Lote mínimo" htmlFor="q_moq" hint="A quantidade sugerida é arredondada para múltiplos deste valor.">
            <Input id="q_moq" name="min_order_qty" inputMode="decimal" />
          </Field>
        </>
      )}
    </ActionDialog>
  );
}
