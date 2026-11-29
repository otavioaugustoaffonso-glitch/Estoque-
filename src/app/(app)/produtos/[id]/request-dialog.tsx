"use client";
import { ActionDialog } from "@/components/app/action-dialog";
import { Field } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { requestPurchaseAction } from "@/app/actions/purchasing";

export function RequestPurchaseDialog({ productId, unit, suggested }: { productId: string; unit: string; suggested: number }) {
  return (
    <ActionDialog
      trigger={<Button variant="outline">Solicitar compra</Button>}
      title="Solicitar compra"
      description="A solicitação fica disponível para o comprador transformar em pedido."
      action={requestPurchaseAction}
      hidden={{ product_id: productId }}
      submitLabel="Enviar solicitação"
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label={`Quantidade (${unit})`} htmlFor="r_qty" required hint={suggested > 0 ? `Sugerido pela previsão: ${suggested}` : undefined}>
          <Input id="r_qty" name="quantity" inputMode="decimal" defaultValue={suggested > 0 ? String(suggested) : ""} required />
        </Field>
        <Field label="Necessário até" htmlFor="r_date">
          <Input id="r_date" name="needed_by" type="date" />
        </Field>
      </div>
      <Field label="Observação" htmlFor="r_reason">
        <Textarea id="r_reason" name="reason" rows={2} />
      </Field>
    </ActionDialog>
  );
}
