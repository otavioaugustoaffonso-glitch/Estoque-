"use client";
import { ActionDialog } from "@/components/app/action-dialog";
import { Field } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createCategoryAction } from "@/app/actions/products";

export function NewCategoryDialog() {
  return (
    <ActionDialog trigger={<Button size="sm">Nova categoria</Button>} title="Nova categoria" action={createCategoryAction} submitLabel="Criar">
      <Field label="Nome" htmlFor="c_name" required>
        <Input id="c_name" name="name" />
      </Field>
    </ActionDialog>
  );
}
