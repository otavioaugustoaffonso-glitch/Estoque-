"use client";
import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { updatePasswordAction } from "@/app/actions/auth";
import { Field, FormError, SubmitButton, useFormFeedback } from "@/components/app/form";
import { Input } from "@/components/ui/input";

export default function ResetPasswordPage() {
  const [state, action] = useActionState(updatePasswordAction, undefined);
  const router = useRouter();
  useFormFeedback(state);
  useEffect(() => {
    if (state?.redirectTo) router.push(state.redirectTo);
  }, [state, router]);
  return (
    <>
      <h1 className="text-[22px] font-semibold tracking-[-0.015em] text-ink">Nova senha</h1>
      <p className="mt-1 text-[13.5px] text-muted-foreground">Escolha uma senha com ao menos 10 caracteres.</p>
      <form action={action} className="mt-6 flex flex-col gap-4" noValidate>
        <FormError state={state} />
        <Field label="Nova senha" htmlFor="password">
          <Input id="password" name="password" type="password" autoComplete="new-password" required />
        </Field>
        <Field label="Confirme a senha" htmlFor="confirm">
          <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
        </Field>
        <SubmitButton size="lg">Salvar senha</SubmitButton>
      </form>
    </>
  );
}
