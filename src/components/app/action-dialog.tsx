"use client";
import * as React from "react";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger, DialogClose } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FormError, SubmitButton, useFormFeedback } from "@/components/app/form";
import type { FormState } from "@/lib/form-state";

/** Diálogo com formulário ligado a uma ação do servidor. Fecha ao concluir. */
export function ActionDialog({
  trigger,
  title,
  description,
  action,
  submitLabel = "Salvar",
  children,
  hidden,
}: {
  trigger: React.ReactElement;
  title: string;
  description?: React.ReactNode;
  action: (state: FormState, form: FormData) => Promise<FormState>;
  submitLabel?: string;
  children: React.ReactNode | ((state: FormState) => React.ReactNode);
  hidden?: Record<string, string>;
}) {
  const [open, setOpen] = React.useState(false);
  const [state, formAction] = useActionState(action, undefined);
  const router = useRouter();
  const onSuccess = React.useCallback(() => {
    setOpen(false);
    router.refresh();
  }, [router]);
  useFormFeedback(state, onSuccess);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form action={formAction} noValidate className="flex min-h-0 flex-col">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            <FormError state={state?.ok ? undefined : state} />
            {typeof children === "function" ? children(state) : children}
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancelar
              </Button>
            </DialogClose>
            <SubmitButton>{submitLabel}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
