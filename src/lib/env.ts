export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
export const APP_ENV = (process.env.NEXT_PUBLIC_APP_ENV ?? "development") as "production" | "demo" | "development";

export function assertSupabaseEnv() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error("Configure NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY (veja docs/CONFIGURACAO.md).");
  }
}

/** true quando as variáveis do Supabase ainda não foram configuradas no servidor. */
export const SUPABASE_MISSING = !SUPABASE_URL || !SUPABASE_ANON_KEY;
