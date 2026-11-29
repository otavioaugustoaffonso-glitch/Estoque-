"use client";
import { useActionState } from "react";
import { createCompanyAction } from "@/app/actions/auth";
import { Field, FormError, SubmitButton } from "@/components/app/form";
import { Input } from "@/components/ui/input";

export function CompanyForm() {
  const [state, action] = useActionState(createCompanyAction, undefined);
  const v = state?.values ?? {};
  return (
    <form action={action} className="mt-8 flex flex-col gap-4 rounded-lg border border-border bg-surface p-5 shadow-xs" noValidate>
      <FormError state={state} />
      <Field label="Nome da empresa" htmlFor="name" required hint="Como sua equipe conhece a empresa.">
        <Input id="name" name="name" required defaultValue={v.name} key={`a${v.name}`} autoFocus />
      </Field>
      <Field label="Razão social" htmlFor="legal_name">
        <Input id="legal_name" name="legal_name" defaultValue={v.legal_name} key={`b${v.legal_name}`} />
      </Field>
      <Field label="CNPJ" htmlFor="cnpj" hint="Opcional. Somente números ou no formato 00.000.000/0000-00.">
        <Input id="cnpj" name="cnpj" inputMode="numeric" defaultValue={v.cnpj} key={`c${v.cnpj}`} />
      </Field>
      <SubmitButton size="lg" pendingText="Criando ambiente…">
        Criar ambiente da empresa
      </SubmitButton>
    </form>
  );
}
