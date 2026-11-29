import type { Metadata } from "next";
import { requirePermission } from "@/lib/session";
import { getWarehouses } from "@/lib/queries";
import { IMPORT_COLUMNS } from "@/lib/import-products";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/section";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Importar produtos" };

export default async function ImportPage() {
  const ctx = await requirePermission("manageCatalog");
  const warehouses = (await getWarehouses(ctx.company.id)).filter((w) => w.active);
  return (
    <div className="max-w-4xl">
      <PageHeader title="Importar produtos" description="Envie uma planilha Excel (.xlsx) ou CSV. Produtos com código já cadastrado são atualizados." back={{ href: "/produtos", label: "Produtos" }} />
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_280px]">
        <ImportForm warehouses={warehouses.map((w) => ({ id: w.id, name: w.name, is_default: w.is_default }))} />
        <Section title="Colunas aceitas">
          <ul className="flex flex-col gap-1.5 text-[12.5px]">
            {IMPORT_COLUMNS.map((c) => (
              <li key={c.key} className="flex justify-between gap-2">
                <span className="text-ink">{c.label}</span>
                {"required" in c && c.required && <span className="text-critical">obrigatória</span>}
              </li>
            ))}
          </ul>
          <a href="/api/modelo-importacao" className="mt-4 inline-block text-[13px] font-medium text-brand hover:underline">
            Baixar planilha modelo
          </a>
        </Section>
      </div>
    </div>
  );
}
