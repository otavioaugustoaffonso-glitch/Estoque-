import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/session";
import { PRIVACY_VERSION } from "@/lib/brand";
import { AcceptForm } from "./accept-form";

export const metadata: Metadata = { title: "Aviso de privacidade" };

export default async function AcceptPage() {
  const ctx = await getContext();
  if (!ctx) redirect("/entrar");
  if (ctx.profile.privacy_version === PRIVACY_VERSION) redirect("/painel");
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-[22px] font-semibold tracking-[-0.015em] text-ink">Aviso de privacidade</h1>
      <p className="mt-2 text-[13.5px] text-muted-foreground">
        {ctx.profile.privacy_version ? "Atualizamos nosso aviso de privacidade." : "Antes de continuar, leia nosso aviso de privacidade."}{" "}
        Ele explica quais dados pessoais tratamos, para quê e como exercer seus direitos.
      </p>
      <Link href="/privacidade" target="_blank" className="mt-3 inline-block text-[13.5px] font-medium text-brand hover:underline">
        Ler o aviso de privacidade (versão {PRIVACY_VERSION})
      </Link>
      <AcceptForm />
    </div>
  );
}
