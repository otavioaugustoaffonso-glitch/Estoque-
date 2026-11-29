import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, asUser, createProduct, createUser, expectDbError, setupCompany, sql } from "./helpers";

// Isolamento multiempresa: um usuário da empresa B nunca pode ler ou alterar
// dados da empresa A, por nenhum caminho (tabelas, views ou funções).
describe("isolamento multiempresa (RLS)", () => {
  let A: Awaited<ReturnType<typeof setupCompany>>;
  let B: Awaited<ReturnType<typeof setupCompany>>;
  let productA: string;
  let supplierA: string;

  beforeAll(async () => {
    A = await setupCompany("Empresa A Teste");
    B = await setupCompany("Empresa B Teste");
    productA = await createProduct(A.admin, A.companyId, { name: "Parafuso A" });
    supplierA = await asUser(A.admin, async (tx) => {
      const [s] = await tx`insert into public.suppliers (company_id, name) values (${A.companyId}, 'Fornecedor A') returning id`;
      await tx`select public.register_movement(${productA}, ${A.warehouseId}, 'manual_entry', 50, 'Entrada inicial', 2)`;
      return s.id as string;
    });
  });

  afterAll(async () => {
    await sql.end();
  });

  it("não lista dados de outra empresa em nenhuma tabela ou view", async () => {
    const tables = [
      "companies", "company_members", "products", "stock_levels", "stock_movements", "suppliers",
      "supplier_products", "warehouses", "purchase_orders", "audit_log", "subscriptions",
      "product_forecast", "supplier_performance", "company_dashboard",
    ];
    await asUser(B.admin, async (tx) => {
      for (const t of tables) {
        const col = t === "companies" ? "id" : "company_id";
        const rows = await tx.unsafe(`select 1 from public.${t} where ${col} = $1`, [A.companyId]);
        expect(rows.length, `vazou dados em ${t}`).toBe(0);
      }
    });
  });

  it("não insere produto em outra empresa", async () => {
    await expectDbError(
      asUser(B.admin, (tx) => tx`insert into public.products (company_id, name, internal_code) values (${A.companyId}, 'X', 'X1')`),
      /row-level security/,
    );
  });

  it("não altera produto de outra empresa (0 linhas afetadas)", async () => {
    const res = await asUser(B.admin, (tx) => tx`update public.products set name = 'hack' where id = ${productA}`);
    expect(res.count).toBe(0);
    const [p] = await sql`select name from public.products where id = ${productA}`;
    expect(p.name).toBe("Parafuso A");
  });

  it("não move produto para a própria empresa", async () => {
    await expectDbError(
      asUser(A.admin, (tx) => tx`update public.products set company_id = ${B.companyId} where id = ${productA}`),
      /row-level security|mover registros/,
    );
  });

  it("não movimenta estoque de outra empresa via função", async () => {
    await expectDbError(
      asUser(B.admin, (tx) => tx`select public.register_movement(${productA}, ${A.warehouseId}, 'sale', 1)`),
      /permissão/,
    );
    await expectDbError(
      asUser(B.admin, (tx) => tx`select public.adjust_inventory(${productA}, ${A.warehouseId}, 0, 'tentativa')`),
      /permissão/,
    );
  });

  it("não cria pedido com fornecedor de outra empresa", async () => {
    await expectDbError(
      asUser(B.admin, (tx) =>
        tx`select public.create_purchase_order(${supplierA}, ${B.warehouseId}, ${tx.json([{ product_id: productA, quantity: 1 }])})`),
      /permissão/,
    );
  });

  it("não vincula fornecedor de outra empresa a produto próprio", async () => {
    const productB = await createProduct(B.admin, B.companyId);
    await expectDbError(
      asUser(B.admin, (tx) =>
        tx`insert into public.supplier_products (company_id, supplier_id, product_id, unit_price) values (${B.companyId}, ${supplierA}, ${productB}, 1)`),
      /inválido/,
    );
  });

  it("não se adiciona como membro de outra empresa", async () => {
    await expectDbError(
      asUser(B.admin, (tx) => tx`insert into public.company_members (company_id, user_id, role) values (${A.companyId}, ${B.admin}, 'admin')`),
      /row-level security/,
    );
  });

  it("não acessa funções da plataforma sem ser administrador da plataforma", async () => {
    await expectDbError(asUser(B.admin, (tx) => tx`select * from public.platform_companies()`), /restrito/);
    await expectDbError(
      asUser(B.admin, (tx) => tx`select public.platform_set_subscription(${B.companyId}, 'empresarial', 'active')`),
      /restrito/,
    );
  });

  it("não altera o próprio plano diretamente", async () => {
    await expectDbError(
      asUser(B.admin, (tx) => tx`update public.companies set plan_id = 'empresarial', subscription_status = 'active' where id = ${B.companyId}`),
      /área de assinaturas/,
    );
  });

  it("anônimo não lê nada", async () => {
    await expectDbError(asUser(null, (tx) => tx`select * from public.products`), /permission denied/);
    await expectDbError(asUser(null, (tx) => tx`select public.create_company('X')`), /permission denied/);
  });

  it("usuário desativado perde acesso imediatamente", async () => {
    const staff = await addMember(A.companyId, "staff");
    const before = await asUser(staff, (tx) => tx`select id from public.products where company_id = ${A.companyId}`);
    expect(before.length).toBeGreaterThan(0);
    await sql`update public.company_members set active = false where user_id = ${staff}`;
    const after = await asUser(staff, (tx) => tx`select id from public.products where company_id = ${A.companyId}`);
    expect(after.length).toBe(0);
  });

  it("usuário sem empresa não vê nada", async () => {
    const lonely = await createUser("Sem empresa");
    const rows = await asUser(lonely, (tx) => tx`select id from public.products`);
    expect(rows.length).toBe(0);
  });
});
