import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

// LGPD: download dos dados pessoais do próprio usuário (JSON).
export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("export_my_data");
  if (error) return NextResponse.json({ error: "Falha ao gerar o arquivo." }, { status: 500 });
  return new NextResponse(JSON.stringify({ gerado_em: new Date().toISOString(), conta: { id: user.id, email: user.email, criado_em: user.created_at }, ...data }, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": 'attachment; filename="meus-dados.json"', "Cache-Control": "no-store" },
  });
}
