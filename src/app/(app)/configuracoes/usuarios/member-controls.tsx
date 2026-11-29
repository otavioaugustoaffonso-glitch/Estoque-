"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { addMemberAction, updateMemberAction } from "@/app/actions/settings";
import { ActionDialog } from "@/components/app/action-dialog";
import { ConfirmButton } from "@/components/app/confirm-button";
import { Field } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { ROLE_LABEL, type MemberRole } from "@/lib/domain";

export function AddMemberDialog({ disabled }: { disabled: boolean }) {
  return (
    <ActionDialog
      trigger={
        <Button size="sm" disabled={disabled} title={disabled ? "Limite de usuários do plano atingido" : undefined}>
          Adicionar usuário
        </Button>
      }
      title="Adicionar usuário"
      description="Crie o acesso com uma senha provisória. Se a pessoa já tiver conta, ela é apenas vinculada à empresa."
      action={addMemberAction}
      submitLabel="Adicionar"
    >
      {(state) => (
        <>
          <Field label="Nome completo" htmlFor="m_name" required>
            <Input id="m_name" name="full_name" defaultValue={state?.values?.full_name} />
          </Field>
          <Field label="E-mail" htmlFor="m_email" required>
            <Input id="m_email" name="email" type="email" defaultValue={state?.values?.email} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Perfil" htmlFor="m_role" required>
              <NativeSelect id="m_role" name="role" defaultValue={state?.values?.role ?? "staff"}>
                {(Object.keys(ROLE_LABEL) as MemberRole[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Senha provisória" htmlFor="m_pass" required hint="Mínimo de 10 caracteres.">
              <Input id="m_pass" name="password" type="text" autoComplete="off" />
            </Field>
          </div>
        </>
      )}
    </ActionDialog>
  );
}

export function MemberControls({ userId, role, active, name }: { userId: string; role: MemberRole; active: boolean; name: string }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  return (
    <div className="inline-flex items-center gap-2">
      {active && (
        <NativeSelect
          aria-label={`Perfil de ${name}`}
          value={role}
          disabled={pending}
          className="h-8 text-[12.5px]"
          onChange={(e) =>
            start(async () => {
              const r = await updateMemberAction(userId, { role: e.target.value });
              if (r.ok) toast.success(r.message);
              else toast.error(r.error);
              router.refresh();
            })
          }
        >
          {(Object.keys(ROLE_LABEL) as MemberRole[]).map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </NativeSelect>
      )}
      <ConfirmButton
        action={() => updateMemberAction(userId, { active: !active })}
        title={active ? `Desativar acesso de ${name}?` : `Reativar acesso de ${name}?`}
        description={active ? "A pessoa perde o acesso imediatamente. O histórico de ações dela é mantido." : "A pessoa volta a acessar a empresa com o perfil anterior."}
        confirmLabel={active ? "Desativar" : "Reativar"}
        destructive={active}
        variant="ghost"
        size="xs"
      >
        {active ? "Desativar" : "Reativar"}
      </ConfirmButton>
    </div>
  );
}
