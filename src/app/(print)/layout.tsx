import { PrintButton } from "./print-button";

export default function PrintLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-white">
      <div className="no-print sticky top-0 flex items-center justify-between border-b border-border bg-surface px-6 py-3">
        <span className="text-[13px] text-muted-foreground">Visualização para impressão. Use “Salvar como PDF” no diálogo de impressão.</span>
        <PrintButton />
      </div>
      <div className="print-full mx-auto max-w-[900px] px-8 py-8">{children}</div>
    </div>
  );
}
