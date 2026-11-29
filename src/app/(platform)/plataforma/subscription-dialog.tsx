"use client";
import { ActionDialog } from "@/components/app/action-dialog";
import { Field } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { setSubscriptionAction } from "@/app/actions/platform";
import { SUBSCRIPTION_LABEL, type SubscriptionStatus } from "@/lib/domain";

export function SubscriptionDialog({ companyId, name, plan, status }: { companyId: string; name: string; plan: string; status: SubscriptionStatus }) {
  return (
    <ActionDialog
      trigger={<Button variant="ghost" size="xs">Assinatura</Button>}
      title={`Assinatura · ${name}`}
      description="Alteração manual (enquanto o gateway de pagamento não estiver integrado). Fica registrada no histórico de assinaturas."
      action={setSubscriptionAction}
      hidden={{ company_id: companyId }}
      submitLabel="Salvar"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Plano" htmlFor="sp_plan">
          <NativeSelect id="sp_plan" name="plan_id" defaultValue={plan}>
            <option value="basico">Básico</option>
            <option value="profissional">Profissional</option>
            <option value="empresarial">Empresarial</option>
          </NativeSelect>
        </Field>
        <Field label="Situação" htmlFor="sp_status">
          <NativeSelect id="sp_status" name="status" defaultValue={status}>
            {(Object.keys(SUBSCRIPTION_LABEL) as SubscriptionStatus[]).map((s) => (
              <option key={s} value={s}>
                {SUBSCRIPTION_LABEL[s]}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <Field label="Fim da avaliação" htmlFor="sp_trial" hint="Somente para a situação “Avaliação”.">
        <Input id="sp_trial" name="trial_ends_at" type="date" />
      </Field>
    </ActionDialog>
  );
}
