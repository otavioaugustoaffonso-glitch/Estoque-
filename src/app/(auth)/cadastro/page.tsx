import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/session";
import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = { title: "Criar conta" };

export default async function SignUpPage() {
  if (await getUser()) redirect("/comecar");
  return (
    <>
      <h1 className="text-[22px] font-semibold tracking-[-0.015em] text-ink">Criar conta</h1>
      <p className="mt-1 text-[13.5px] text-muted-foreground">14 dias de avaliação do plano Profissional, sem cartão de crédito.</p>
      <SignUpForm />
      <p className="mt-6 text-[13px] text-muted-foreground">
        Já tem conta?{" "}
        <Link href="/entrar" className="font-medium text-brand hover:underline">
          Entrar
        </Link>
      </p>
    </>
  );
}
