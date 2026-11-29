"use client";
import Link from "next/link";
import { useActionState } from "react";
import { signInAction } from "@/app/actions/auth";
import { Field, FormError, SubmitButton } from "@/components/app/form";
import { Input } from "@/components/ui/input";

export function SignInForm({ next }: { next?: string }) {
  const [state, action] = useActionState(signInAction, undefined);
  return (
    <form action={action} className="mt-6 flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next ?? ""} />
      <FormError state={state} />
      <Field label="E-mail" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.values?.email} key={state?.values?.email} autoFocus />
      </Field>
      <Field label="Senha" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <div className="-mt-1 text-right">
        <Link href="/recuperar" className="text-[12.5px] text-muted-foreground hover:text-ink">
          Esqueci minha senha
        </Link>
      </div>
      <SubmitButton size="lg" pendingText="Entrando…">
        Entrar
      </SubmitButton>
    </form>
  );
}
