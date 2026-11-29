import type { Metadata } from "next";
import { requirePermission } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { Section } from "@/components/app/section";
import { ConfirmButton } from "@/components/app/confirm-button";
import { deleteCategoryAction } from "@/app/actions/settings";
import { NewCategoryDialog } from "./new-category";
import { int } from "@/lib/format";

export const metadata: Metadata = { title: "Categorias" };

export default async function CategoriesPage() {
  const ctx = await requirePermission("manageCatalog");
  const supabase = await createClient();
  const [{ data: cats }, { data: prods }] = await Promise.all([
    supabase.from("categories").select("id, name").eq("company_id", ctx.company.id).order("name"),
    supabase.from("products").select("category_id").eq("company_id", ctx.company.id).eq("active", true),
  ]);
  const count = (prods ?? []).reduce<Record<string, number>>((a, p) => (p.category_id ? ((a[p.category_id] = (a[p.category_id] ?? 0) + 1), a) : a), {});
  return (
    <Section title="Categorias de produtos" flush actions={<NewCategoryDialog />}>
      {(cats ?? []).length === 0 ? (
        <p className="px-4 py-8 text-center text-[13px] text-muted-foreground">Nenhuma categoria. Crie categorias para organizar e filtrar produtos.</p>
      ) : (
        <ul>
          {(cats ?? []).map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5 text-[13px] last:border-0">
              <span className="text-ink">
                {c.name} <span className="num text-muted-foreground">· {int(count[c.id] ?? 0)} produtos</span>
              </span>
              <ConfirmButton action={deleteCategoryAction.bind(null, c.id)} title={`Remover a categoria ${c.name}?`} description="Os produtos desta categoria ficarão sem categoria. Nenhum produto é excluído." confirmLabel="Remover" destructive variant="ghost" size="xs">
                Remover
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
