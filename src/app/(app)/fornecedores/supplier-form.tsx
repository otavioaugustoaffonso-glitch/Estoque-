"use client";
import Link from "next/link";
import { useActionState } from "react";
import { saveSupplierAction } from "@/app/actions/suppliers";
import { Field, FormError, SubmitButton } from "@/components/app/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export function SupplierForm({ initial, cancelHref }: { initial?: Record<string, unknown> & { id?: string }; cancelHref: string }) {
  const [state, action] = useActionState(saveSupplierAction, undefined);
  const v: Record<string, unknown> = { ...initial, ...(state?.values ?? {}) };
  const fe = state?.fieldErrors ?? {};
  return (
    <form action={action} key={JSON.stringify(state?.values ?? {}).length} noValidate className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5 shadow-xs md:p-6">
      {initial?.id && <input type="hidden" name="id" value={initial.id} />}
      <FormError state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome" htmlFor="name" required error={fe.name} className="sm:col-span-2">
          <Input id="name" name="name" defaultValue={s(v.name)} required />
        </Field>
        <Field label="CNPJ" htmlFor="cnpj" error={fe.cnpj}>
          <Input id="cnpj" name="cnpj" inputMode="numeric" defaultValue={s(v.cnpj)} />
        </Field>
        <Field label="Prazo médio de entrega informado (dias)" htmlFor="declared_lead_time_days" error={fe.declared_lead_time_days} hint="O prazo real é calculado automaticamente pelos recebimentos.">
          <Input id="declared_lead_time_days" name="declared_lead_time_days" inputMode="decimal" defaultValue={s(v.declared_lead_time_days)} />
        </Field>
        <Field label="Contato" htmlFor="contact_name">
          <Input id="contact_name" name="contact_name" defaultValue={s(v.contact_name)} />
        </Field>
        <Field label="Telefone" htmlFor="phone">
          <Input id="phone" name="phone" type="tel" defaultValue={s(v.phone)} />
        </Field>
        <Field label="E-mail" htmlFor="email" error={fe.email} className="sm:col-span-2">
          <Input id="email" name="email" type="email" defaultValue={s(v.email)} />
        </Field>
        <Field label="Observações" htmlFor="notes" className="sm:col-span-2">
          <Textarea id="notes" name="notes" defaultValue={s(v.notes)} rows={3} />
        </Field>
      </div>
      <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
        <Button variant="outline" asChild>
          <Link href={cancelHref}>Cancelar</Link>
        </Button>
        <SubmitButton>{initial?.id ? "Salvar alterações" : "Cadastrar fornecedor"}</SubmitButton>
      </div>
    </form>
  );
}
