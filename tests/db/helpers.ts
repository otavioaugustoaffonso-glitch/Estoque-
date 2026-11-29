// Utilitários para testar o banco como o Supabase faz: cada consulta roda com
// o papel "authenticated" e o JWT do usuário em request.jwt.claims, então o
// RLS e auth.uid() funcionam exatamente como em produção.
import postgres from "postgres";
import { randomUUID } from "node:crypto";

export const sql = postgres({
  host: process.env.PGHOST ?? "localhost",
  port: Number(process.env.PGPORT ?? 5432),
  user: process.env.PGUSER ?? "postgres",
  password: process.env.PGPASSWORD ?? "postgres",
  database: process.env.LOCAL_DB ?? "estoque_local",
  onnotice: () => {},
  max: 4,
});

export type Tx = postgres.TransactionSql;

export async function createUser(name = "Usuário"): Promise<string> {
  const id = randomUUID();
  await sql`
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
    values (${id}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            ${`${id}@teste.local`}, ${sql.json({ full_name: name })}, now(), now(), now())`;
  return id;
}

/** Executa fn como o usuário informado (RLS ativo). Erros propagam. */
export async function asUser<T>(userId: string | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return (await sql.begin(async (tx) => {
    const claims = userId ? { sub: userId, role: "authenticated" } : { role: "anon" };
    await tx`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`;
    await tx.unsafe(`set local role ${userId ? "authenticated" : "anon"}`);
    return fn(tx);
  })) as T;
}

export async function asService<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return (await sql.begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ role: "service_role" })}, true)`;
    await tx.unsafe("set local role service_role");
    return fn(tx);
  })) as T;
}

export async function expectDbError(p: Promise<unknown>, match: RegExp) {
  try {
    await p;
  } catch (e) {
    const msg = (e as Error).message;
    if (!match.test(msg)) throw new Error(`Erro inesperado: ${msg}`);
    return;
  }
  throw new Error(`Era esperado erro ${match}, mas a operação foi aceita.`);
}

/** Cria empresa com o usuário como admin e retorna ids úteis. */
export async function setupCompany(name: string) {
  const admin = await createUser(`Admin ${name}`);
  const companyId = await asUser(admin, async (tx) => {
    const [r] = await tx`select public.create_company(${name}) as id`;
    return r.id as string;
  });
  const [wh] = await sql`select id from public.warehouses where company_id = ${companyId} and is_default`;
  return { admin, companyId, warehouseId: wh.id as string };
}

export async function addMember(companyId: string, role: "admin" | "manager" | "buyer" | "staff") {
  const id = await createUser(role);
  await sql`insert into public.company_members (company_id, user_id, role) values (${companyId}, ${id}, ${role})`;
  return id;
}

export async function createProduct(userId: string, companyId: string, values: Record<string, unknown> = {}) {
  return asUser(userId, async (tx) => {
    const row = {
      company_id: companyId,
      name: "Produto",
      internal_code: `P-${randomUUID().slice(0, 8)}`,
      ...values,
    };
    const [p] = await tx`insert into public.products ${tx(row)} returning id`;
    return p.id as string;
  });
}
