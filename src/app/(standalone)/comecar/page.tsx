import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/session";
import { PRIVACY_VERSION } from "@/lib/brand";
import { CompanyForm } from "./company-form";

export const metadata: Metadata = { title: "Cadastrar empresa" };

export default async function StartPage({ searchParams }: { searchParams: Promise<{ nova?: string }> }) {
  const ctx = await getContext();
  if (!ctx) redirect("/entrar");
  if (ctx.profile.privacy_version !== PRIVACY_VERSION) redirect("/aceite");
  const sp = await searchParams;
  if (ctx.company && !sp.nova) redirect("/painel");
  return (
    <div className="mx-auto max-w-lg">
      <p className="text-label">Passo 1 de 1</p>
      <h1 className="mt-2 text-[22px] font-semibold tracking-[-0.015em] text-ink">Cadastre sua empresa</h1>
      <p className="mt-1 text-[13.5px] text-muted-foreground">
        Cada empresa tem um ambiente próprio e isolado: produtos, fornecedores, estoque, usuários e configurações. Você será o
        administrador e poderá convidar sua equipe em seguida.
      </p>
      <CompanyForm />
    </div>
  );
}
