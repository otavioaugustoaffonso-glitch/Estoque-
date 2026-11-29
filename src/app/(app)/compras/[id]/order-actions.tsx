"use client";
import { ActionDialog } from "@/components/app/action-dialog";
import { Field } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cancelOrderAction, receiveOrderAction, sendOrderAction } from "@/app/actions/purchasing";
import { qty } from "@/lib/format";

export function SendDialog({ orderId }: { orderId: string }) {
  return (
    <ActionDialog
      trigger={<Button>Marcar como enviado</Button>}
      title="Enviar ao fornecedor"
      description="Registra a data de envio, usada para medir o prazo real de entrega. O envio do pedido ao fornecedor (e-mail, portal ou telefone) é feito por vocês."
      action={sendOrderAction}
      hidden={{ order_id: orderId }}
      submitLabel="Confirmar envio"
    >
      <Field label="Entrega prevista" htmlFor="s_expected" hint="Se vazio, usa a data já informada ou o prazo do fornecedor.">
        <Input id="s_expected" name="expected_at" type="date" />
      </Field>
    </ActionDialog>
  );
}

export function ReceiveDialog({ orderId, items }: { orderId: string; items: { id: string; name: string; unit: string; pending: number }[] }) {
  return (
    <ActionDialog
      trigger={<Button variant="outline">Registrar recebimento</Button>}
      title="Registrar recebimento"
      description="Informe o que chegou. Recebimentos parciais mantêm o pedido aberto para o restante."
      action={receiveOrderAction}
      hidden={{ order_id: orderId }}
      submitLabel="Confirmar recebimento"
    >
      <div className="flex flex-col gap-3">
        {items.map((i) => (
          <div key={i.id} className="grid grid-cols-[minmax(0,1fr)_120px] items-center gap-3">
            <label htmlFor={`qty_${i.id}`} className="text-[13px] text-ink">
              {i.name}
              <span className="num block text-[12px] text-muted-foreground">
                pendente {qty(i.pending)} {i.unit}
              </span>
            </label>
            <Input id={`qty_${i.id}`} name={`qty_${i.id}`} inputMode="decimal" defaultValue={String(i.pending)} className="num text-right" />
          </div>
        ))}
      </div>
      <Field label="Observação" htmlFor="r_notes" hint="Ex.: número da nota fiscal.">
        <Textarea id="r_notes" name="notes" rows={2} />
      </Field>
    </ActionDialog>
  );
}

export function CancelDialog({ orderId }: { orderId: string }) {
  return (
    <ActionDialog
      trigger={<Button variant="ghost" className="text-critical">Cancelar pedido</Button>}
      title="Cancelar pedido"
      description="Pedidos cancelados deixam de contar como estoque a caminho. Esta ação não pode ser desfeita."
      action={cancelOrderAction}
      hidden={{ order_id: orderId }}
      submitLabel="Cancelar pedido"
    >
      <Field label="Motivo" htmlFor="c_reason" required>
        <Textarea id="c_reason" name="reason" rows={2} required />
      </Field>
    </ActionDialog>
  );
}
