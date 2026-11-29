// Tipos e rótulos do domínio (espelham o banco em supabase/migrations).

export type MemberRole = "admin" | "manager" | "buyer" | "staff";
export type ForecastStatus = "critical" | "urgent" | "attention" | "normal" | "inactive";
export type MovementType =
  | "purchase_receipt"
  | "manual_entry"
  | "sale"
  | "internal_use"
  | "loss"
  | "damage"
  | "customer_return"
  | "supplier_return"
  | "adjustment"
  | "transfer_out"
  | "transfer_in";
export type PoStatus = "draft" | "pending_approval" | "approved" | "sent" | "partially_received" | "received" | "canceled";
export type RequestStatus = "pending" | "approved" | "rejected" | "converted" | "canceled";
export type SubscriptionStatus = "trialing" | "active" | "past_due" | "canceled";

export const ROLE_LABEL: Record<MemberRole, string> = {
  admin: "Administrador",
  manager: "Gerente",
  buyer: "Comprador",
  staff: "Funcionário",
};

export const ROLE_DESCRIPTION: Record<MemberRole, string> = {
  admin: "Acesso total: usuários, configurações, assinatura e todos os módulos.",
  manager: "Cadastros, ajustes de inventário, aprovação de compras e relatórios.",
  buyer: "Fornecedores, cotações, pedidos de compra e recebimentos.",
  staff: "Consulta, movimentações do dia a dia, recebimentos e solicitações de compra.",
};

export const STATUS_LABEL: Record<ForecastStatus, string> = {
  critical: "Crítico",
  urgent: "Urgente",
  attention: "Atenção",
  normal: "Normal",
  inactive: "Inativo",
};

export const STATUS_HINT: Record<ForecastStatus, string> = {
  critical: "Risco de acabar antes da próxima entrega",
  urgent: "Atingiu o ponto de reposição",
  attention: "Aproximando-se do ponto de reposição",
  normal: "Estoque adequado",
  inactive: "Produto arquivado",
};

export const MOVEMENT_LABEL: Record<MovementType, string> = {
  purchase_receipt: "Recebimento de compra",
  manual_entry: "Entrada avulsa",
  sale: "Venda",
  internal_use: "Consumo interno",
  loss: "Perda",
  damage: "Avaria",
  customer_return: "Devolução de cliente",
  supplier_return: "Devolução ao fornecedor",
  adjustment: "Ajuste de inventário",
  transfer_out: "Transferência (saída)",
  transfer_in: "Transferência (entrada)",
};

/** Tipos que o usuário registra pelo formulário simples de movimentação. */
export const SIMPLE_MOVEMENTS: { type: MovementType; direction: "in" | "out"; roles: MemberRole[]; reasonRequired: boolean }[] = [
  { type: "sale", direction: "out", roles: ["admin", "manager", "buyer", "staff"], reasonRequired: false },
  { type: "internal_use", direction: "out", roles: ["admin", "manager", "buyer", "staff"], reasonRequired: false },
  { type: "manual_entry", direction: "in", roles: ["admin", "manager", "buyer"], reasonRequired: true },
  { type: "customer_return", direction: "in", roles: ["admin", "manager", "buyer", "staff"], reasonRequired: true },
  { type: "loss", direction: "out", roles: ["admin", "manager", "staff"], reasonRequired: true },
  { type: "damage", direction: "out", roles: ["admin", "manager", "staff"], reasonRequired: true },
  { type: "supplier_return", direction: "out", roles: ["admin", "manager", "buyer"], reasonRequired: true },
];

export const PO_STATUS_LABEL: Record<PoStatus, string> = {
  draft: "Rascunho",
  pending_approval: "Aguardando aprovação",
  approved: "Aprovado",
  sent: "Enviado ao fornecedor",
  partially_received: "Recebido parcialmente",
  received: "Recebido",
  canceled: "Cancelado",
};

export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
  pending: "Pendente",
  approved: "Aprovada",
  rejected: "Recusada",
  converted: "Convertida em pedido",
  canceled: "Cancelada",
};

export const SUBSCRIPTION_LABEL: Record<SubscriptionStatus, string> = {
  trialing: "Avaliação",
  active: "Ativa",
  past_due: "Pagamento pendente",
  canceled: "Cancelada",
};

export const UNITS = ["un", "cx", "pct", "kg", "g", "L", "mL", "m", "m²", "par", "rolo", "fardo"];

/** Permissões no app (o banco aplica as mesmas regras de forma independente). */
export const PERMISSIONS = {
  manageCatalog: ["admin", "manager"],
  manageSuppliers: ["admin", "manager", "buyer"],
  adjustInventory: ["admin", "manager"],
  transfer: ["admin", "manager", "staff"],
  createPurchaseOrder: ["admin", "manager", "buyer"],
  approvePurchaseOrder: ["admin", "manager"],
  cancelPurchaseOrder: ["admin", "manager"],
  receive: ["admin", "manager", "buyer", "staff"],
  requestPurchase: ["admin", "manager", "buyer", "staff"],
  decideRequest: ["admin", "manager", "buyer"],
  viewReports: ["admin", "manager", "buyer"],
  viewAudit: ["admin", "manager"],
  manageCompany: ["admin"],
} as const satisfies Record<string, readonly MemberRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: MemberRole | null | undefined, permission: Permission) {
  return !!role && (PERMISSIONS[permission] as readonly MemberRole[]).includes(role);
}

export type PlanFeatures = {
  forecast: boolean;
  supplier_compare: boolean;
  purchasing: boolean;
  advanced_reports: boolean;
  api_access: boolean;
  multi_warehouse: boolean;
};

export type ForecastRow = {
  product_id: string;
  company_id: string;
  name: string;
  internal_code: string;
  sku: string | null;
  barcode: string | null;
  location: string | null;
  unit: string;
  category_id: string | null;
  active: boolean;
  min_stock: number;
  max_stock: number | null;
  safety_stock: number;
  unit_cost: number;
  on_hand: number;
  reserved: number;
  available: number;
  on_order: number;
  next_expected_at: string | null;
  requested_qty: number;
  stock_position: number;
  consumed_in_window: number;
  lost_in_window: number;
  window_days: number;
  days_considered: number;
  daily_consumption: number;
  consumption_source: "historico" | "manual" | "manual_inicial";
  lead_time_days: number;
  lead_time_source: "produto" | "fornecedor" | "padrao_empresa";
  reorder_point: number;
  days_until_stockout: number | null;
  stockout_date: string | null;
  status: ForecastStatus;
  status_rank: number;
  order_by_date: string | null;
  target_stock: number;
  recommended_qty: number;
  suggested_supplier_id: string | null;
  suggested_supplier_name: string | null;
  suggested_unit_price: number | null;
  suggested_supplier_score: number | null;
  min_order_qty: number;
  stock_value: number;
};

/** O PostgREST devolve numeric como string; normaliza os campos numéricos. */
export function toNumbers<T extends Record<string, unknown>>(row: T, keys: (keyof T)[]): T {
  const out = { ...row };
  for (const k of keys) {
    const v = out[k];
    if (v !== null && v !== undefined && typeof v === "string") (out as Record<string, unknown>)[k as string] = Number(v);
  }
  return out;
}

const FORECAST_NUMERIC: (keyof ForecastRow)[] = [
  "min_stock", "max_stock", "safety_stock", "unit_cost", "on_hand", "reserved", "available", "on_order",
  "requested_qty", "stock_position", "consumed_in_window", "lost_in_window", "days_considered", "daily_consumption",
  "lead_time_days", "reorder_point", "days_until_stockout", "target_stock", "recommended_qty", "suggested_unit_price",
  "suggested_supplier_score", "min_order_qty", "stock_value",
];

export function normalizeForecast(row: Record<string, unknown>): ForecastRow {
  return toNumbers(row as ForecastRow, FORECAST_NUMERIC);
}
