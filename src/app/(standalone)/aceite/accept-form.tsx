"use client";
import { useActionState } from "react";
import { acceptPrivacyAction } from "@/app/actions/auth";
import { FormError, SubmitButton } from "@/components/app/form";
import { Checkbox } from "@/components/ui/checkbox";

export function AcceptForm() {
  const [state, action] = useActionState(acceptPrivacyAction, undefined);
  return (
    <form action={action} className="mt-6 flex flex-col gap-4">
      <FormError state={state} />
      <label className="flex items-start gap-2.5 text-[13.5px] text-ink-2">
        <Checkbox name="accept" className="mt-0.5" />
        Li e aceito o aviso de privacidade.
      </label>
      <SubmitButton>Continuar</SubmitButton>
    </form>
  );
}
