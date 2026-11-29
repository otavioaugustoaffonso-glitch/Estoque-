"use client";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <h1 className="text-[17px] font-semibold text-ink">Algo deu errado ao carregar esta página</h1>
      <p className="mt-2 text-[13.5px] text-muted-foreground">
        Tente novamente. Se o problema continuar, informe o código abaixo ao suporte.
      </p>
      {error.digest && <p className="num mt-3 font-mono text-[12px] text-faint">{error.digest}</p>}
      <Button className="mt-6" onClick={reset}>
        Tentar novamente
      </Button>
    </div>
  );
}
