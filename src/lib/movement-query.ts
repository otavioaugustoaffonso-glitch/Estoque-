import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { MOVEMENT_LABEL } from "@/lib/domain";

export type MovementFilters = { produto?: string; tipo?: string; de?: string; ate?: string };
const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

export function movementQuery(supabase: Awaited<ReturnType<typeof createClient>>, companyId: string, sp: MovementFilters) {
  let q = supabase
    .from("stock_movements")
    .select("id, type, quantity, balance_after, unit_cost, reason, created_at, created_by, product:products(id, name, internal_code, unit), warehouse:warehouses(name)", { count: "exact" })
    .eq("company_id", companyId);
  if (sp.produto && /^[0-9a-f-]{36}$/.test(sp.produto)) q = q.eq("product_id", sp.produto);
  if (sp.tipo && sp.tipo in MOVEMENT_LABEL) q = q.eq("type", sp.tipo);
  if (isDate(sp.de)) q = q.gte("created_at", `${sp.de}T00:00:00-03:00`);
  if (isDate(sp.ate)) q = q.lte("created_at", `${sp.ate}T23:59:59.999-03:00`);
  return q.order("created_at", { ascending: false });
}

