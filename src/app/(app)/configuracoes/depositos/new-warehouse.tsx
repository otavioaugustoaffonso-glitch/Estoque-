"use client";
import { ActionDialog } from "@/components/app/action-dialog";
import { Field } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveWarehouseAction } from "@/app/actions/settings";

export function NewWarehouseDialog() {
  return (
    <ActionDialog trigger={<Button size="sm">Novo depósito</Button>} title="Novo depósito" action={saveWarehouseAction} submitLabel="Criar">
      <Field label="Nome" htmlFor="w_name" required>
        <Input id="w_name" name="name" />
      </Field>
      <Field label="Código" htmlFor="w_code" required hint="Curto, sem espaços. Ex.: LOJA2.">
        <Input id="w_code" name="code" />
      </Field>
    </ActionDialog>
  );
}
