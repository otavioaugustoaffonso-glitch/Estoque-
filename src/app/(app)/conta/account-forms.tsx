"use client";
import { useActionState } from "react";
import { changeEmailAction, changePasswordAction, updateProfileAction } from "@/app/actions/account";
import { Field, FormError, SubmitButton, useFormFeedback } from "@/components/app/form";
import { Input } from "@/components/ui/input";

export function ProfileForm({ fullName, phone }: { fullName: string; phone: string }) {
  const [state, action] = useActionState(updateProfileAction, undefined);
  useFormFeedback(state);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end" noValidate>
      <div className="sm:col-span-3">
        <FormError state={state?.ok ? undefined : state} />
      </div>
      <Field label="Nome completo" htmlFor="full_name">
        <Input id="full_name" name="full_name" defaultValue={state?.values?.full_name ?? fullName} />
      </Field>
      <Field label="Celular (WhatsApp)" htmlFor="phone" hint="Opcional. Usado para alertas por WhatsApp.">
        <Input id="phone" name="phone" type="tel" defaultValue={state?.values?.phone ?? phone} />
      </Field>
      <SubmitButton variant="outline" className="sm:mb-[22px]">Salvar</SubmitButton>
    </form>
  );
}

export function EmailForm() {
  const [state, action] = useActionState(changeEmailAction, undefined);
  useFormFeedback(state);
  return (
    <form action={action} key={state?.at ?? 0} className="flex flex-col gap-3 sm:flex-row sm:items-end" noValidate>
      <Field label="Novo e-mail" htmlFor="new_email" className="flex-1" error={state?.error}>
        <Input id="new_email" name="email" type="email" />
      </Field>
      <SubmitButton variant="outline" className={state?.error ? "sm:mb-[22px]" : ""}>Alterar e-mail</SubmitButton>
    </form>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState(changePasswordAction, undefined);
  useFormFeedback(state);
  return (
    <form action={action} key={state?.at ?? 0} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end" noValidate>
      <div className="sm:col-span-3">
        <FormError state={state?.ok ? undefined : state} />
      </div>
      <Field label="Nova senha" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="new-password" />
      </Field>
      <Field label="Confirmar senha" htmlFor="confirm">
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" />
      </Field>
      <SubmitButton variant="outline">Alterar senha</SubmitButton>
    </form>
  );
}
