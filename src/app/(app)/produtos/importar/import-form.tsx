"use client";
import Link from "next/link";
import { useActionState } from "react";
import { importProductsAction } from "@/app/actions/import";
import { Field, SubmitButton } from "@/components/app/form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

export function ImportForm({ warehouses }: { warehouses: { id: string; name: string; is_default: boolean }[] }) {
  const [state, action] = useActionState(importProductsAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5 shadow-xs">
      {state?.error && (
        <div role="alert" className="rounded-md border border-[#efc9c4] bg-critical-bg px-3 py-2 text-[13px] text-critical">
          <p className="font-medium">{state.error}</p>
          {state.errors && (
            <ul className="mt-2 list-disc pl-5 text-[12.5px]">
              {state.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {state?.ok && (
        <div role="status" className="rounded-md border border-border bg-normal-bg px-3 py-2 text-[13px] text-normal">
          {state.ok}{" "}
          <Link href="/produtos" className="font-medium underline">
            Ver produtos
          </Link>
        </div>
      )}
      <Field label="Arquivo" htmlFor="file" required hint="Até 5 MB e 5.000 linhas. A primeira linha deve conter os nomes das colunas.">
        <Input id="file" name="file" type="file" accept=".xlsx,.csv,.txt" required className="h-auto py-1.5" />
      </Field>
      <Field label="Depósito do saldo inicial" htmlFor="warehouse_id" hint="A coluna “Quantidade atual” é lançada como saldo inicial dos produtos novos.">
        <NativeSelect id="warehouse_id" name="warehouse_id" defaultValue={warehouses.find((w) => w.is_default)?.id}>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <div className="flex justify-end border-t border-border pt-4">
        <SubmitButton pendingText="Importando…">Importar</SubmitButton>
      </div>
    </form>
  );
}
