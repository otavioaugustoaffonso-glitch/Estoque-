import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md px-4 py-24 text-center">
      <p className="text-label">Erro 404</p>
      <h1 className="mt-2 text-[20px] font-semibold text-ink">Página não encontrada</h1>
      <p className="mt-2 text-[13.5px] text-muted-foreground">O endereço pode estar incorreto ou o registro não existe mais.</p>
      <Link href="/painel" className="mt-6 inline-block text-[13.5px] font-medium text-brand hover:underline">
        Voltar ao painel
      </Link>
    </div>
  );
}
