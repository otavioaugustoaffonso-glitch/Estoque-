"use client";
import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordResetAction } from "@/app/actions/auth";
import { Field, FormError, SubmitButton } from "@/components/app/form";
import { Input } from "@/components/ui/input";

export default function RecoverPage() {
  const [state, action] = useActionState(requestPasswordResetAction, undefined);
  return (
    <>
      <h1 className="text-[22px] font-semibold tracking-[-0.015em] text-ink">Recuperar senha</h1>
      <p className="mt-1 text-[13.5px] text-muted-foreground">Enviaremos um link para você criar uma nova senha.</p>
      {state?.ok ? (
        <div className="mt-6 rounded-md border border-border bg-normal-bg px-4 py-3 text-[13.5px] text-normal" role="status">
          {state.ok}
        </div>
      ) : (
        <form action={action} className="mt-6 flex flex-col gap-4" noValidate>
          <FormError state={state} />
          <Field label="E-mail" htmlFor="email">
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </Field>
          <SubmitButton size="lg" pendingText="Enviando…">
            Enviar link
          </SubmitButton>
        </form>
      )}
      <p className="mt-6 text-[13px]">
        <Link href="/entrar" className="font-medium text-brand hover:underline">
          Voltar para entrar
        </Link>
      </p>
    </>
  );
}
