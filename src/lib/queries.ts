import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { normalizeForecast, type ForecastRow } from "@/lib/domain";

/** Previsão de todos os produtos ativos da empresa (RLS garante o isolamento). */
export const getForecast = cache(async (companyId: string): Promise<ForecastRow[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_forecast")
    .select("*")
    .eq("company_id", companyId)
    .eq("active", true)
    .order("status_rank")
    .order("days_until_stockout", { ascending: true, nullsFirst: false })
    .limit(5000);
  if (error) throw new Error(error.message);
  return (data ?? []).map(normalizeForecast);
});

export const getAlertCount = cache(async (companyId: string) => {
  const supabase = await createClient();
  const { count } = await supabase
    .from("product_forecast")
    .select("product_id", { count: "exact", head: true })
    .eq("company_id", companyId)
    .in("status", ["critical", "urgent"]);
  return count ?? 0;
});

export const getWarehouses = cache(async (companyId: string) => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("warehouses")
    .select("id, name, code, is_default, active")
    .eq("company_id", companyId)
    .order("is_default", { ascending: false })
    .order("name");
  return (data ?? []) as { id: string; name: string; code: string; is_default: boolean; active: boolean }[];
});

export const getCategories = cache(async (companyId: string) => {
  const supabase = await createClient();
  const { data } = await supabase.from("categories").select("id, name").eq("company_id", companyId).order("name");
  return (data ?? []) as { id: string; name: string }[];
});

export const getSuppliersLite = cache(async (companyId: string) => {
  const supabase = await createClient();
  const { data } = await supabase.from("suppliers").select("id, name, declared_lead_time_days").eq("company_id", companyId).eq("active", true).order("name");
  return (data ?? []) as { id: string; name: string; declared_lead_time_days: number | null }[];
});
