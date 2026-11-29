"use client";
import { useActionState } from "react";
import { saveCompanyAction } from "@/app/actions/settings";
import { Field, FormError, SubmitButton, useFormFeedback } from "@/components/app/form";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

function Group({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-x-8 gap-y-4 border-b border-border py-6 first:pt-0 last:border-0 md:grid-cols-[240px_minmax(0,1fr)]">
      <div>
        <legend className="text-[13.5px] font-semibold text-ink">{title}</legend>
        {description && <p className="mt-1 text-[12.5px] text-muted-foreground">{description}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

export function CompanyForm({ initial }: { initial: Record<string, unknown> }) {
  const [state, action] = useActionState(saveCompanyAction, undefined);
  useFormFeedback(state);
  const v = { ...initial, ...(state?.error ? state.values : {}) } as Record<string, unknown>;
  return (
    <form action={action} key={state?.at ?? (state?.error ? "e" + JSON.stringify(state.values).length : 0)} noValidate className="rounded-lg border border-border bg-surface p-5 shadow-xs md:p-6">
      {state?.error && (
        <div className="mb-4">
          <FormError state={state} />
        </div>
      )}
      <Group title="Dados da empresa">
        <Field label="Nome" htmlFor="name" required>
          <Input id="name" name="name" defaultValue={s(v.name)} />
        </Field>
        <Field label="Razão social" htmlFor="legal_name">
          <Input id="legal_name" name="legal_name" defaultValue={s(v.legal_name)} />
        </Field>
        <Field label="CNPJ" htmlFor="cnpj">
          <Input id="cnpj" name="cnpj" inputMode="numeric" defaultValue={s(v.cnpj)} />
        </Field>
      </Group>
      <Group title="Motor de previsão" description="Padrões para todos os produtos. Cada produto pode ter valores próprios.">
        <Field label="Janela de análise do consumo (dias)" htmlFor="forecast_window_days" hint="Período usado para calcular o consumo médio diário.">
          <Input id="forecast_window_days" name="forecast_window_days" inputMode="numeric" defaultValue={s(v.forecast_window_days)} />
        </Field>
        <Field label="Prazo padrão de reposição (dias)" htmlFor="default_lead_time_days" hint="Usado quando o produto não tem fornecedor com prazo.">
          <Input id="default_lead_time_days" name="default_lead_time_days" inputMode="decimal" defaultValue={s(v.default_lead_time_days)} />
        </Field>
        <Field label="Margem do alerta de atenção (%)" htmlFor="attention_margin_pct" hint="Avisa quando a posição estiver até esta margem acima do ponto de reposição.">
          <Input id="attention_margin_pct" name="attention_margin_pct" inputMode="decimal" defaultValue={s(v.attention_margin_pct)} />
        </Field>
        <Field label="Cobertura desejada após a compra (dias)" htmlFor="review_cycle_days" hint="Define a quantidade sugerida quando o produto não tem estoque máximo.">
          <Input id="review_cycle_days" name="review_cycle_days" inputMode="numeric" defaultValue={s(v.review_cycle_days)} />
        </Field>
      </Group>
      <Group title="Escolha de fornecedor" description="Pesos (0 a 1) da recomendação: o sistema não escolhe só pelo menor preço.">
        <Field label="Preço" htmlFor="weight_price">
          <Input id="weight_price" name="weight_price" inputMode="decimal" defaultValue={s(v.weight_price)} />
        </Field>
        <Field label="Prazo de entrega real" htmlFor="weight_lead_time">
          <Input id="weight_lead_time" name="weight_lead_time" inputMode="decimal" defaultValue={s(v.weight_lead_time)} />
        </Field>
        <Field label="Confiabilidade (entregas no prazo)" htmlFor="weight_reliability">
          <Input id="weight_reliability" name="weight_reliability" inputMode="decimal" defaultValue={s(v.weight_reliability)} />
        </Field>
      </Group>
      <Group title="Regras de operação">
        <label className="flex items-start gap-2.5 text-[13px] text-ink-2 sm:col-span-2">
          <Checkbox name="require_po_approval" defaultChecked={!!v.require_po_approval} className="mt-0.5" />
          <span>
            <span className="font-medium text-ink">Exigir aprovação de pedidos criados por compradores</span>
            <span className="block text-muted-foreground">Gerentes e administradores aprovam antes do envio ao fornecedor.</span>
          </span>
        </label>
        <label className="flex items-start gap-2.5 text-[13px] text-ink-2 sm:col-span-2">
          <Checkbox name="allow_negative_stock" defaultChecked={!!v.allow_negative_stock} className="mt-0.5" />
          <span>
            <span className="font-medium text-ink">Permitir saldo negativo</span>
            <span className="block text-muted-foreground">Não recomendado. Quando desligado, saídas maiores que o saldo são bloqueadas.</span>
          </span>
        </label>
      </Group>
      <div className="flex justify-end border-t border-border pt-5">
        <SubmitButton>Salvar configurações</SubmitButton>
      </div>
    </form>
  );
}
