import { requireContext } from "@/lib/session";
import { can } from "@/lib/domain";
import { PageHeader } from "@/components/app/page-header";
import { SettingsNav } from "./settings-nav";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireContext();
  const admin = can(ctx.role, "manageCompany");
  const catalog = can(ctx.role, "manageCatalog");
  const items = [
    admin && { href: "/configuracoes", label: "Empresa" },
    admin && { href: "/configuracoes/usuarios", label: "Usuários" },
    catalog && { href: "/configuracoes/depositos", label: "Depósitos" },
    catalog && { href: "/configuracoes/categorias", label: "Categorias" },
    admin && { href: "/configuracoes/alertas", label: "Notificações" },
    admin && { href: "/configuracoes/plano", label: "Plano e assinatura" },
    can(ctx.role, "viewAudit") && { href: "/configuracoes/auditoria", label: "Auditoria" },
  ].filter(Boolean) as { href: string; label: string }[];
  return (
    <>
      <PageHeader title="Configurações" description={ctx.company.name} />
      {items.length > 0 ? (
        <SettingsNav items={items} />
      ) : null}
      {children}
    </>
  );
}
