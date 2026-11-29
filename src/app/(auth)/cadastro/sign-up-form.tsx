"use client";
import Link from "next/link";
import { useActionState } from "react";
import { signUpAction } from "@/app/actions/auth";
import { Field, FormError, SubmitButton } from "@/components/app/form";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";

export function SignUpForm() {
  const [state, action] = useActionState(signUpAction, undefined);
  if (state?.ok) {
    return (
      <div className="mt-6 rounded-md border border-border bg-normal-bg px-4 py-3 text-[13.5px] text-normal" role="status">
        {state.ok}
      </div>
    );
  }
  return (
    <form action={action} className="mt-6 flex flex-col gap-4" noValidate>
      <FormError state={state} />
      <Field label="Nome completo" htmlFor="full_name" error={state?.fieldErrors?.full_name}>
        <Input id="full_name" name="full_name" autoComplete="name" required defaultValue={state?.values?.full_name} key={`n${state?.values?.full_name}`} />
      </Field>
      <Field label="E-mail de trabalho" htmlFor="email" error={state?.fieldErrors?.email}>
        <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.values?.email} key={`e${state?.values?.email}`} />
      </Field>
      <Field label="Senha" htmlFor="password" hint="Mínimo de 10 caracteres." error={state?.fieldErrors?.password}>
        <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={10} />
      </Field>
      <label className="flex items-start gap-2.5 text-[13px] text-ink-2">
        <Checkbox name="accept" className="mt-0.5" />
        <span>
          Li e aceito o{" "}
          <Link href="/privacidade" target="_blank" className="font-medium text-brand hover:underline">
            aviso de privacidade
          </Link>
          .
        </span>
      </label>
      <SubmitButton size="lg" pendingText="Criando conta…">
        Criar conta
      </SubmitButton>
    </form>
  );
}
