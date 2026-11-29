"use client";
import * as React from "react";
import { useActionState } from "react";
import { registerMovementAction } from "@/app/actions/movements";
import { Field, FormError, SubmitButton, useFormFeedback } from "@/components/app/form";
import { ProductPicker, type PickerProduct } from "@/components/app/product-picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { can, MOVEMENT_LABEL, SIMPLE_MOVEMENTS, type MemberRole } from "@/lib/domain";
import { cn } from "@/lib/utils";

type Kind = "out" | "in" | "adjustment" | "transfer";

export function MovementForm({
  products,
  warehouses,
  role,
  defaultProduct,
}: {
  products: PickerProduct[];
  warehouses: { id: string; name: string; is_default: boolean }[];
  role: MemberRole;
  defaultProduct?: string;
}) {
  const [state, action] = useActionState(registerMovementAction, undefined);
  const [kind, setKind] = React.useState<Kind>("out");
  useFormFeedback(state);
  const allowed = SIMPLE_MOVEMENTS.filter((m) => m.roles.includes(role));
  const types = allowed.filter((m) => (kind === "in" ? m.direction === "in" : m.direction === "out"));
  const [type, setType] = React.useState<string>(types[0]?.type ?? "");
  const def = SIMPLE_MOVEMENTS.find((m) => m.type === type);
  const defaultWh = warehouses.find((w) => w.is_default)?.id ?? warehouses[0]?.id;
  const keep = state?.values;

  const kinds: { k: Kind; label: string; show: boolean }[] = [
    { k: "out", label: "Saída", show: allowed.some((m) => m.direction === "out") },
    { k: "in", label: "Entrada", show: allowed.some((m) => m.direction === "in") },
    { k: "adjustment", label: "Ajuste de inventário", show: can(role, "adjustInventory") },
    { k: "transfer", label: "Transferência", show: can(role, "transfer") && warehouses.length > 1 },
  ];

  return (
    <form action={action} key={state?.at ?? 0} noValidate className="rounded-lg border border-border bg-surface shadow-xs">
      <input type="hidden" name="kind" value={kind === "in" || kind === "out" ? "simple" : kind} />
      <div role="tablist" aria-label="Tipo de movimentação" className="flex gap-1 overflow-x-auto border-b border-border px-3 pt-3">
        {kinds
          .filter((k) => k.show)
          .map((k) => (
            <button
              key={k.k}
              type="button"
              role="tab"
              aria-selected={kind === k.k}
              onClick={() => {
                setKind(k.k);
                const first = allowed.find((m) => (k.k === "in" ? m.direction === "in" : m.direction === "out"));
                if (first) setType(first.type);
              }}
              className={cn(
                "-mb-px border-b-2 px-3 pb-2.5 text-[13px] font-medium whitespace-nowrap",
                kind === k.k ? "border-brand text-ink" : "border-transparent text-muted-foreground hover:text-ink",
              )}
            >
              {k.label}
            </button>
          ))}
      </div>

      <div className="flex flex-col gap-4 p-5">
        <FormError state={state?.ok ? undefined : state} />
        <Field label="Produto" htmlFor="product_id" required>
          <ProductPicker products={products} name="product_id" defaultValue={keep?.product_id || defaultProduct} />
        </Field>

        {(kind === "in" || kind === "out") && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Tipo" htmlFor="type" required>
                <NativeSelect id="type" name="type" value={type} onChange={(e) => setType(e.target.value)}>
                  {types.map((t) => (
                    <option key={t.type} value={t.type}>
                      {MOVEMENT_LABEL[t.type]}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Depósito" htmlFor="warehouse_id" required>
                <NativeSelect id="warehouse_id" name="warehouse_id" defaultValue={keep?.warehouse_id || defaultWh}>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Quantidade" htmlFor="quantity" required>
                <Input id="quantity" name="quantity" inputMode="decimal" required autoComplete="off" />
              </Field>
              {type === "manual_entry" && (
                <Field label="Custo unitário (R$)" htmlFor="unit_cost" hint="Atualiza o custo médio do produto.">
                  <Input id="unit_cost" name="unit_cost" inputMode="decimal" />
                </Field>
              )}
            </div>
            <Field label={def?.reasonRequired ? "Justificativa" : "Observação"} htmlFor="reason" required={def?.reasonRequired}>
              <Textarea id="reason" name="reason" rows={2} placeholder={def?.reasonRequired ? "Obrigatória para este tipo de movimentação" : "Opcional (ex.: número da nota ou do pedido de venda)"} />
            </Field>
          </>
        )}

        {kind === "adjustment" && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Depósito" htmlFor="warehouse_id" required>
                <NativeSelect id="warehouse_id" name="warehouse_id" defaultValue={defaultWh}>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Quantidade contada" htmlFor="counted" required hint="O sistema registra a diferença em relação ao saldo atual.">
                <Input id="counted" name="counted" inputMode="decimal" required />
              </Field>
            </div>
            <Field label="Justificativa" htmlFor="reason" required>
              <Textarea id="reason" name="reason" rows={2} placeholder="Ex.: contagem mensal do inventário" />
            </Field>
          </>
        )}

        {kind === "transfer" && (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="De" htmlFor="from_id" required>
                <NativeSelect id="from_id" name="from_id" defaultValue={defaultWh}>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Para" htmlFor="to_id" required>
                <NativeSelect id="to_id" name="to_id" defaultValue={warehouses.find((w) => w.id !== defaultWh)?.id}>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Quantidade" htmlFor="quantity" required>
                <Input id="quantity" name="quantity" inputMode="decimal" required />
              </Field>
            </div>
            <Field label="Observação" htmlFor="reason">
              <Textarea id="reason" name="reason" rows={2} />
            </Field>
          </>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-border bg-surface-2/40 px-5 py-3">
        <p className="text-[12px] text-muted-foreground">Registrado automaticamente com data, hora e seu usuário.</p>
        <SubmitButton pendingText="Registrando…">Registrar</SubmitButton>
      </div>
    </form>
  );
}
