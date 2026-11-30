import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/session";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Entrar" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; erro?: string; confirmado?: string }> }) {
  if (await getUser()) redirect("/painel");
  const sp = await searchParams;
  return (
    <>
      <h1 className="text-[22px] font-semibold tracking-[-0.015em] text-ink">Entrar</h1>
      <p className="mt-1 text-[13.5px] text-muted-foreground">Acesse o painel da sua empresa.</p>
      {sp.confirmado && (
        <p className="mt-4 rounded-md border border-border bg-normal-bg px-3 py-2 text-[13px] text-normal" role="status">
          E-mail confirmado. Entre com seu e-mail e senha.
        </p>
      )}
      {sp.erro === "link" && (
        <p className="mt-4 rounded-md border border-border bg-attention-bg px-3 py-2 text-[13px] text-attention">
          O link é inválido ou expirou. Entre com sua senha ou solicite um novo link.
        </p>
      )}
      <SignInForm next={sp.next} />
      <p className="mt-6 text-[13px] text-muted-foreground">
        Ainda não tem conta?{" "}
        <Link href="/cadastro" className="font-medium text-brand hover:underline">
          Cadastre sua empresa
        </Link>
      </p>
    </>
  );
}
