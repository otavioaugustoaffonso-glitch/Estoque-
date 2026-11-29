import type { Metadata } from "next";
import Link from "next/link";
import { requireContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABEL } from "@/lib/domain";
import { when } from "@/lib/format";
import { PRIVACY_VERSION } from "@/lib/brand";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/section";
import { ConfirmButton } from "@/components/app/confirm-button";
import { requestDeletionAction, signOutEverywhereAction } from "@/app/actions/account";
import { EmailForm, PasswordForm, ProfileForm } from "./account-forms";

export const metadata: Metadata = { title: "Minha conta" };

export default async function AccountPage() {
  const ctx = await requireContext();
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("full_name, email, phone, privacy_accepted_at, deletion_requested_at").eq("id", ctx.user.id).single();
  return (
    <div className="max-w-3xl">
      <PageHeader title="Minha conta" description={`${ROLE_LABEL[ctx.role]} em ${ctx.company.name}`} />
      <div className="flex flex-col gap-6">
        <Section title="Dados pessoais">
          <ProfileForm fullName={profile?.full_name ?? ""} phone={profile?.phone ?? ""} />
        </Section>
        <Section title="E-mail de acesso" description={profile?.email}>
          <EmailForm />
        </Section>
        <Section title="Senha e sessões">
          <PasswordForm />
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-4 text-[13px]">
            <span className="text-muted-foreground">Encerra o acesso em todos os dispositivos, inclusive este.</span>
            <ConfirmButton action={signOutEverywhereAction} title="Sair de todos os dispositivos?" description="Você precisará entrar novamente em todos os aparelhos." confirmLabel="Encerrar sessões">
              Sair de todos os dispositivos
            </ConfirmButton>
          </div>
        </Section>
        <Section title="Privacidade e seus dados (LGPD)">
          <ul className="flex flex-col gap-3 text-[13px]">
            <li className="flex items-center justify-between gap-3">
              <span className="text-ink-2">
                Aviso de privacidade aceito (versão {PRIVACY_VERSION}) {profile?.privacy_accepted_at && <span className="text-muted-foreground">em {when(profile.privacy_accepted_at)}</span>}
              </span>
              <Link href="/privacidade" className="font-medium text-brand hover:underline">
                Ler aviso
              </Link>
            </li>
            <li className="flex items-center justify-between gap-3 border-t border-border pt-3">
              <span className="text-ink-2">Baixar uma cópia dos meus dados pessoais</span>
              <a href="/api/meus-dados" className="font-medium text-brand hover:underline">
                Baixar (JSON)
              </a>
            </li>
            <li className="flex items-center justify-between gap-3 border-t border-border pt-3">
              <span className="text-ink-2">
                Solicitar exclusão da minha conta
                {profile?.deletion_requested_at && <span className="block text-[12px] text-attention">Pedido registrado em {when(profile.deletion_requested_at)}.</span>}
              </span>
              {!profile?.deletion_requested_at && (
                <ConfirmButton
                  action={requestDeletionAction}
                  title="Solicitar exclusão da conta?"
                  description="Seus dados pessoais serão excluídos ou anonimizados. Registros de movimentações de estoque são mantidos de forma anonimizada, pois fazem parte do histórico da empresa."
                  confirmLabel="Solicitar exclusão"
                  destructive
                  size="xs"
                >
                  Solicitar
                </ConfirmButton>
              )}
            </li>
          </ul>
        </Section>
      </div>
    </div>
  );
}
