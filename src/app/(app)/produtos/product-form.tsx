"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { saveProductAction } from "@/app/actions/products";
import { Field, FormError, SubmitButton } from "@/components/app/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { UNITS } from "@/lib/domain";

export type ProductFormValues = Partial<Record<string, string | number | null>>;

function str(v: unknown) {
  return v === null || v === undefined ? "" : String(v);
}

function Group({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-x-8 gap-y-4 border-b border-border py-6 first:pt-0 last:border-0 md:grid-cols-[220px_minmax(0,1fr)]">
      <legend className="sr-only">{title}</legend>
      <div>
        <h2 className="text-[13.5px] font-semibold text-ink">{title}</h2>
        {description && <p className="mt-1 text-[12.5px] text-muted-foreground">{description}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

export function ProductForm({
  initial,
  categories,
  warehouses,
  cancelHref,
}: {
  initial?: ProductFormValues & { id?: string };
  categories: { id: string; name: string }[];
  warehouses: { id: string; name: string; is_default: boolean }[];
  cancelHref: string;
}) {
  const [state, action] = useActionState(saveProductAction, undefined);
  const v: ProductFormValues = { ...initial, ...(state?.values ?? {}) };
  const fe = state?.fieldErrors ?? {};
  const [mode, setMode] = useState(str(v.consumption_mode) || "auto");
  const isNew = !initial?.id;
  const k = state?.at ?? JSON.stringify(state?.values ?? {}).length;

  return (
    <form action={action} key={k} noValidate className="rounded-lg border border-border bg-surface p-5 shadow-xs md:p-6">
      {initial?.id && <input type="hidden" name="id" value={initial.id} />}
      {state?.error && (
        <div className="mb-5">
          <FormError state={state} />
        </div>
      )}

      <Group title="Identificação" description="Como o item é encontrado na empresa e nos fornecedores.">
        <Field label="Nome" htmlFor="name" required error={fe.name} className="sm:col-span-2">
          <Input id="name" name="name" defaultValue={str(v.name)} required aria-invalid={!!fe.name} />
        </Field>
        <Field label="Código interno" htmlFor="internal_code" required error={fe.internal_code}>
          <Input id="internal_code" name="internal_code" defaultValue={str(v.internal_code)} required aria-invalid={!!fe.internal_code} />
        </Field>
        <Field label="SKU" htmlFor="sku">
          <Input id="sku" name="sku" defaultValue={str(v.sku)} />
        </Field>
        <Field label="Código de barras" htmlFor="barcode">
          <Input id="barcode" name="barcode" inputMode="numeric" defaultValue={str(v.barcode)} />
        </Field>
        <Field
          label="Categoria"
          htmlFor="category_id"
          hint={
            <Link href="/configuracoes/categorias" className="text-brand hover:underline">
              Gerenciar categorias
            </Link>
          }
        >
          <NativeSelect id="category_id" name="category_id" defaultValue={str(v.category_id)}>
            <option value="">Sem categoria</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Descrição" htmlFor="description" className="sm:col-span-2">
          <Textarea id="description" name="description" defaultValue={str(v.description)} rows={2} />
        </Field>
        <Field label="Unidade de medida" htmlFor="unit" required>
          <NativeSelect id="unit" name="unit" defaultValue={str(v.unit) || "un"}>
            {UNITS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Localização física" htmlFor="location" hint="Ex.: Corredor B, prateleira 3.">
          <Input id="location" name="location" defaultValue={str(v.location)} />
        </Field>
      </Group>

      <Group title="Estoque e custo" description="Limites usados nos alertas e no cálculo da quantidade a comprar.">
        <Field label="Estoque mínimo" htmlFor="min_stock" required error={fe.min_stock}>
          <Input id="min_stock" name="min_stock" inputMode="decimal" defaultValue={str(v.min_stock ?? 0)} />
        </Field>
        <Field label="Estoque máximo" htmlFor="max_stock" error={fe.max_stock} hint="Opcional. Limita a quantidade sugerida.">
          <Input id="max_stock" name="max_stock" inputMode="decimal" defaultValue={str(v.max_stock)} />
        </Field>
        <Field label="Estoque de segurança" htmlFor="safety_stock" required error={fe.safety_stock} hint="Reserva para atrasos e picos de consumo.">
          <Input id="safety_stock" name="safety_stock" inputMode="decimal" defaultValue={str(v.safety_stock ?? 0)} />
        </Field>
        <Field label="Custo unitário (R$)" htmlFor="unit_cost" required error={fe.unit_cost} hint={isNew ? undefined : "Atualizado automaticamente pelo custo médio das entradas."}>
          <Input id="unit_cost" name="unit_cost" inputMode="decimal" defaultValue={str(v.unit_cost ?? 0)} />
        </Field>
      </Group>

      <Group title="Previsão" description="Deixe em branco para usar o padrão da empresa e o prazo real do fornecedor recomendado.">
        <Field label="Prazo de reposição (dias)" htmlFor="lead_time_days" error={fe.lead_time_days} hint="Substitui o prazo do fornecedor.">
          <Input id="lead_time_days" name="lead_time_days" inputMode="decimal" defaultValue={str(v.lead_time_days)} />
        </Field>
        <Field label="Janela de análise (dias)" htmlFor="forecast_window_days" error={fe.forecast_window_days} hint="Período usado no consumo médio.">
          <Input id="forecast_window_days" name="forecast_window_days" inputMode="numeric" defaultValue={str(v.forecast_window_days)} />
        </Field>
        <Field label="Consumo médio" htmlFor="consumption_mode">
          <NativeSelect id="consumption_mode" name="consumption_mode" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="auto">Calcular pelo histórico</option>
            <option value="manual">Informar manualmente</option>
          </NativeSelect>
        </Field>
        <Field
          label="Consumo médio diário informado"
          htmlFor="manual_daily_consumption"
          error={fe.manual_daily_consumption}
          hint={mode === "auto" ? "Usado só enquanto houver menos de 14 dias de histórico." : "Usado em todos os cálculos deste produto."}
        >
          <Input id="manual_daily_consumption" name="manual_daily_consumption" inputMode="decimal" defaultValue={str(v.manual_daily_consumption)} />
        </Field>
      </Group>

      {isNew && (
        <Group title="Saldo inicial" description="Quantidade existente hoje. Fica registrada como a primeira movimentação.">
          <Field label="Quantidade atual" htmlFor="initial_quantity">
            <Input id="initial_quantity" name="initial_quantity" inputMode="decimal" defaultValue={str(v.initial_quantity)} />
          </Field>
          <Field label="Depósito" htmlFor="warehouse_id">
            <NativeSelect id="warehouse_id" name="warehouse_id" defaultValue={str(v.warehouse_id) || warehouses.find((w) => w.is_default)?.id}>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </Group>
      )}

      <div className="mt-2 flex flex-col-reverse gap-2 border-t border-border pt-5 sm:flex-row sm:justify-end">
        <Button variant="outline" asChild>
          <Link href={cancelHref}>Cancelar</Link>
        </Button>
        <SubmitButton>{isNew ? "Cadastrar produto" : "Salvar alterações"}</SubmitButton>
      </div>
    </form>
  );
}
