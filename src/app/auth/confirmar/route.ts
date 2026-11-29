import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { PRIVACY_VERSION } from "@/lib/brand";

// Recebe os links de e-mail do Supabase (confirmação de cadastro e recuperação).
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const nextParam = url.searchParams.get("next") ?? "/painel";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/painel";
  const supabase = await createClient();

  let ok = false;
  if (code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type) ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;

  if (!ok) return NextResponse.redirect(new URL("/entrar?erro=link", url.origin));

  // O aceite de privacidade feito no cadastro é gravado ao confirmar o e-mail.
  const { data } = await supabase.auth.getUser();
  if (data.user?.user_metadata?.privacy_version === PRIVACY_VERSION) {
    await supabase
      .from("profiles")
      .update({ privacy_version: PRIVACY_VERSION, privacy_accepted_at: new Date().toISOString(), full_name: data.user.user_metadata.full_name ?? "" })
      .eq("id", data.user.id)
      .is("privacy_version", null);
  }
  return NextResponse.redirect(new URL(next, url.origin));
}
