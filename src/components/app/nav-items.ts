import {
  Bell,
  Boxes,
  ArrowLeftRight,
  ShoppingCart,
  Truck,
  BarChart3,
  Settings,
  LayoutGrid,
  Building2,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; badgeKey?: "alerts" };

export const NAV_MAIN: NavItem[] = [
  { href: "/painel", label: "Painel", icon: LayoutGrid },
  { href: "/alertas", label: "Alertas", icon: Bell, badgeKey: "alerts" },
  { href: "/produtos", label: "Produtos", icon: Boxes },
  { href: "/movimentacoes", label: "Movimentações", icon: ArrowLeftRight },
  { href: "/compras", label: "Compras", icon: ShoppingCart },
  { href: "/fornecedores", label: "Fornecedores", icon: Truck },
];

export const NAV_SECONDARY: NavItem[] = [
  { href: "/relatorios", label: "Relatórios", icon: BarChart3 },
  { href: "/configuracoes", label: "Configurações", icon: Settings },
];

export const NAV_PLATFORM: NavItem = { href: "/plataforma", label: "Plataforma", icon: Building2 };
