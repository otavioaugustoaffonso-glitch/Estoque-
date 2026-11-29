// Teste ponta a ponta (navegador real) contra o app rodando em BASE_URL com
// o Supabase local (scripts/local-supabase). Imprime PASS/FAIL por cenário.
//
//   npm run local:up && npm run build && npx next start -p 3100
//   BASE_URL=http://localhost:3100 node tests/e2e/run.mjs
import { createRequire } from "node:module";
// require() respeita NODE_PATH (Playwright instalado globalmente) e node_modules.
const { chromium, devices } = createRequire(import.meta.url)("playwright");
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const DB = process.env.LOCAL_DB ?? "estoque_local";
const OUT = new URL("./output/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const stamp = Date.now().toString(36);
const PASS = "Senha-Teste-2026!";
const results = [];
const jsErrors = [];

function psql(sql) {
  return execFileSync("psql", ["-h", "localhost", "-U", "postgres", "-d", DB, "-Atc", sql], { env: { ...process.env, PGPASSWORD: process.env.PGPASSWORD ?? "postgres" } })
    .toString()
    .trim();
}

async function step(name, fn) {
  try {
    await fn();
    results.push(["PASS", name]);
    console.log("PASS", name);
  } catch (e) {
    results.push(["FAIL", name, e.message.split("\n")[0]]);
    console.log("FAIL", name, "—", e.message.split("\n")[0]);
  }
}
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const go = (page, path) => page.goto(BASE + path, { waitUntil: "domcontentloaded" });
const toast = (page, text) => page.getByText(text).first().waitFor({ timeout: 15000 });

async function newPage(browser, opts = { viewport: { width: 1280, height: 860 } }) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => jsErrors.push(`${page.url()}: ${e.message}`));
  return { ctx, page };
}

async function signUp(page, name, email, company) {
  await go(page, "/cadastro");
  await page.fill("#full_name", name);
  await page.fill("#email", email);
  await page.fill("#password", PASS);
  await page.getByRole("checkbox").first().click();
  await page.getByRole("button", { name: "Criar conta" }).click();
  await page.waitForURL("**/comecar", { timeout: 20000, waitUntil: "commit" });
  await page.fill("#name", company);
  await page.getByRole("button", { name: "Criar ambiente da empresa" }).click();
  await page.waitForURL("**/painel**", { timeout: 20000, waitUntil: "commit" });
}

async function signIn(page, email, password = PASS) {
  await go(page, "/entrar");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/(painel|aceite)/, { timeout: 20000, waitUntil: "commit" });
}

const browser = await chromium.launch();
const adminEmail = `admin-${stamp}@teste.local`;
const staffEmail = `func-${stamp}@teste.local`;
const otherEmail = `outra-${stamp}@teste.local`;
const { page } = await newPage(browser);
let productId = "";
let orderId = "";

await step("anônimo é redirecionado para o login", async () => {
  await go(page, "/produtos");
  await page.waitForURL("**/entrar", { waitUntil: "commit" });
});

await step("cadastro exige aceite de privacidade", async () => {
  await go(page, "/cadastro");
  await page.fill("#full_name", "Ana Teste");
  await page.fill("#email", adminEmail);
  await page.fill("#password", PASS);
  await page.getByRole("button", { name: "Criar conta" }).click();
  await page.getByText("É preciso aceitar o aviso de privacidade.").waitFor();
});

await step("cadastro + criação do ambiente da empresa", async () => {
  await signUp(page, "Ana Teste", adminEmail, `Empresa E2E ${stamp}`);
  await page.getByText("Nenhum produto cadastrado").first().waitFor();
  const n = psql(`select count(*) from companies c join company_members m on m.company_id=c.id join auth.users u on u.id=m.user_id where u.email='${adminEmail}' and m.role='admin'`);
  expect(n === "1", "empresa/admin não criados");
});

await step("login com senha errada mantém o e-mail", async () => {
  const { page: p2, ctx } = await newPage(browser);
  await go(p2, "/entrar");
  await p2.fill("#email", adminEmail);
  await p2.fill("#password", "errada-123456");
  await p2.getByRole("button", { name: "Entrar" }).click();
  await p2.getByText("E-mail ou senha incorretos.").waitFor();
  expect((await p2.inputValue("#email")) === adminEmail, "e-mail não preservado");
  await ctx.close();
});

await step("cadastra fornecedor", async () => {
  await go(page, "/fornecedores/novo");
  await page.fill("#name", "Fornecedor E2E");
  await page.fill("#declared_lead_time_days", "7");
  await page.getByRole("button", { name: "Cadastrar fornecedor" }).click();
  await page.waitForURL(/\/fornecedores\/[0-9a-f-]{36}/, { waitUntil: "commit" });
  await page.getByText("Fornecedor cadastrado").waitFor();
});

await step("valida campos do produto (máximo < mínimo)", async () => {
  await go(page, "/produtos/novo");
  await page.fill("#name", "Filtro de óleo");
  await page.fill("#internal_code", "FO-1");
  await page.fill("#min_stock", "50");
  await page.fill("#max_stock", "10");
  await page.getByRole("button", { name: "Cadastrar produto" }).click();
  await page.getByText("O estoque máximo deve ser maior ou igual ao mínimo.").first().waitFor();
  expect((await page.inputValue("#name")) === "Filtro de óleo", "valores não preservados após erro");
});

await step("cadastra produto com saldo inicial", async () => {
  await page.fill("#max_stock", "500");
  await page.fill("#min_stock", "20");
  await page.fill("#safety_stock", "30");
  await page.fill("#unit_cost", "18,90");
  await page.fill("#lead_time_days", "7");
  await page.selectOption("#consumption_mode", "manual");
  await page.fill("#manual_daily_consumption", "10");
  await page.fill("#initial_quantity", "100");
  await page.getByRole("button", { name: "Cadastrar produto" }).click();
  await page.waitForURL(/\/produtos\/[0-9a-f-]{36}/, { waitUntil: "commit" });
  productId = page.url().match(/produtos\/([0-9a-f-]{36})/)[1];
  await page.getByText("Produto cadastrado.").waitFor();
});

await step("previsão do exemplo: ponto de reposição 100 → Urgente", async () => {
  await page.getByText("Atingiu o ponto de reposição").first().waitFor();
  const row = await page.locator("dt", { hasText: "Ponto de reposição" }).locator("..").innerText();
  expect(row.includes("100"), `ponto de reposição inesperado: ${row}`);
});

await step("código interno duplicado é recusado", async () => {
  await go(page, "/produtos/novo");
  await page.fill("#name", "Outro");
  await page.fill("#internal_code", "FO-1");
  await page.getByRole("button", { name: "Cadastrar produto" }).click();
  await page.getByText("Já existe um produto com este código interno.").waitFor();
});

await step("registra cotação (vincula fornecedor)", async () => {
  await go(page, `/produtos/${productId}`);
  await page.getByRole("button", { name: "Registrar cotação" }).click();
  await page.selectOption("#q_supplier", { label: "Fornecedor E2E" });
  await page.fill("#q_price", "17,50");
  await page.fill("#q_lead", "7");
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await toast(page, "Cotação registrada.");
  await page.getByText("Recomendado").first().waitFor();
});

await step("registra venda e atualiza o saldo", async () => {
  await go(page, `/movimentacoes/nova?produto=${productId}`);
  await page.fill("#quantity", "15");
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await toast(page, "Movimentação registrada.");
  const bal = psql(`select sum(quantity) from stock_levels where product_id='${productId}'`);
  expect(Number(bal) === 85, `saldo ${bal}`);
});

await step("saída maior que o saldo é bloqueada", async () => {
  await page.fill("#quantity", "9999");
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await page.getByText(/Saldo insuficiente/).waitFor();
});

await step("perda exige justificativa", async () => {
  await page.selectOption("#type", "loss");
  await page.fill("#quantity", "1");
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await page.getByText("Informe a justificativa.").waitFor();
});

await step("ajuste de inventário grava a diferença", async () => {
  await go(page, `/movimentacoes/nova?produto=${productId}`);
  await page.getByRole("tab", { name: "Ajuste de inventário" }).click();
  await page.fill("#counted", "80");
  await page.fill("#reason", "Contagem E2E");
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await toast(page, "Movimentação registrada.");
  const q = psql(`select quantity from stock_movements where product_id='${productId}' and type='adjustment'`);
  expect(Number(q) === -5, `ajuste ${q}`);
});

await step("alerta aparece na central e gera pedido pela recomendação", async () => {
  await go(page, "/alertas");
  await page.getByRole("link", { name: "Filtro de óleo" }).first().waitFor();
  await page.getByRole("button", { name: "Selecionar todos com sugestão" }).click();
  await page.getByRole("button", { name: "Gerar pedidos de compra" }).click();
  await page.waitForURL("**/compras", { waitUntil: "commit" });
  orderId = psql(`select o.id from purchase_orders o join purchase_order_items i on i.order_id=o.id where i.product_id='${productId}'`);
  expect(orderId.length === 36, "pedido não criado");
  const st = psql(`select status from purchase_orders where id='${orderId}'`);
  expect(st === "approved", `status ${st}`);
});

await step("pedido em aberto evita compra duplicada", async () => {
  const rec = psql(`select recommended_qty from product_forecast where product_id='${productId}'`);
  expect(Number(rec) === 0, `ainda recomenda ${rec}`);
});

await step("envia pedido e registra recebimento parcial e total", async () => {
  const mark = (m) => process.env.E2E_DEBUG && console.log("  ·", m);
  await go(page, `/compras/${orderId}`);
  await page.getByRole("button", { name: "Marcar como enviado" }).click();
  mark("abriu envio");
  await page.getByRole("button", { name: "Confirmar envio" }).click();
  await toast(page, "Pedido marcado como enviado ao fornecedor.");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  mark("diálogo fechado");
  await page.getByText("Enviado ao fornecedor").first().waitFor();
  mark("enviado ok");
  const total = Number(psql(`select quantity from purchase_order_items where order_id='${orderId}'`));
  await page.getByRole("button", { name: "Registrar recebimento" }).click();
  await page.locator('input[name^="qty_"]').fill("100");
  await page.getByRole("button", { name: "Confirmar recebimento" }).click();
  await toast(page, "Recebimento registrado. O estoque foi atualizado.");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  expect(psql(`select status from purchase_orders where id='${orderId}'`) === "partially_received", "não ficou parcial");
  await page.reload();
  await page.getByRole("button", { name: "Registrar recebimento" }).click();
  const rest = await page.locator('input[name^="qty_"]').inputValue();
  expect(Number(rest) === total - 100, `pendente ${rest}`);
  await page.getByRole("button", { name: "Confirmar recebimento" }).click();
  await toast(page, "Recebimento registrado. O estoque foi atualizado.");
  expect(psql(`select status from purchase_orders where id='${orderId}'`) === "received", "não recebido");
  const bal = Number(psql(`select sum(quantity) from stock_levels where product_id='${productId}'`));
  expect(bal === 80 + total, `saldo ${bal}`);
});

await step("exporta produtos em Excel", async () => {
  const res = await page.request.get(BASE + "/api/exportar/produtos");
  expect(res.status() === 200, `status ${res.status()}`);
  expect((res.headers()["content-type"] ?? "").includes("spreadsheetml"), "não é xlsx");
});

await step("importa produtos por CSV", async () => {
  const csv = "Código interno;Nome;Categoria;Unidade;Quantidade atual;Estoque mínimo;Custo unitário\nIMP-1;Luva nitrílica;EPI;cx;12;5;48,00\nIMP-2;Pano industrial;Insumos;rolo;3;2;39,90\n";
  writeFileSync(OUT + "import.csv", csv);
  await go(page, "/produtos/importar");
  await page.setInputFiles("#file", OUT + "import.csv");
  await page.getByRole("button", { name: "Importar" }).click();
  await page.getByText("Importação concluída: 2 produto(s) criado(s) e 0 atualizado(s).").waitFor({ timeout: 20000 });
  const q = psql(`select sum(s.quantity) from stock_levels s join products p on p.id=s.product_id where p.internal_code in ('IMP-1','IMP-2') and p.company_id=(select company_id from products where id='${productId}')`);
  expect(Number(q) === 15, `saldo importado ${q}`);
});

await step("importação com erro não grava nada", async () => {
  writeFileSync(OUT + "bad.csv", "Código interno;Nome;Estoque mínimo\nBAD-1;;abc\n");
  await go(page, "/produtos/importar");
  await page.setInputFiles("#file", OUT + "bad.csv");
  await page.getByRole("button", { name: "Importar" }).click();
  await page.getByText(/Nenhum produto foi importado/).waitFor();
  expect(psql(`select count(*) from products where internal_code='BAD-1'`) === "0", "gravou linha inválida");
});

await step("relatórios abrem e exportam", async () => {
  for (const r of ["reposicao", "consumo", "parados", "fornecedores", "compras", "perdas", "rupturas"]) {
    await go(page, `/relatorios/${r}`);
    await page.locator("h1").first().waitFor();
    const res = await page.request.get(`${BASE}/api/exportar/relatorio/${r}`);
    expect(res.status() === 200, `${r}: ${res.status()}`);
  }
});

await step("administrador adiciona funcionário", async () => {
  await go(page, "/configuracoes/usuarios");
  await page.getByRole("button", { name: "Adicionar usuário" }).click();
  await page.fill("#m_name", "Bruno Funcionário");
  await page.fill("#m_email", staffEmail);
  await page.selectOption("#m_role", "staff");
  await page.fill("#m_pass", PASS);
  await page.getByRole("button", { name: "Adicionar", exact: true }).click();
  await toast(page, /Usuário criado/);
});

const { page: staff, ctx: staffCtx } = await newPage(browser, { ...devices["iPhone 13"] });
await step("funcionário: aceite de privacidade no primeiro acesso", async () => {
  await signIn(staff, staffEmail);
  await staff.waitForURL("**/aceite", { waitUntil: "commit" });
  await staff.getByRole("checkbox").click();
  await staff.getByRole("button", { name: "Continuar" }).click();
  await staff.waitForURL("**/painel**", { waitUntil: "commit" });
});

await step("funcionário não cadastra produto nem acessa gestão", async () => {
  await go(staff, "/produtos");
  await staff.locator("h1", { hasText: "Produtos" }).waitFor();
  expect((await staff.getByRole("link", { name: "Novo produto" }).count()) === 0, "botão de cadastro visível");
  await go(staff, "/produtos/novo");
  await staff.waitForURL("**/painel?negado=1", { waitUntil: "commit" });
  await go(staff, "/configuracoes/usuarios");
  await staff.waitForURL(/\/painel/, { waitUntil: "commit" });
  await go(staff, "/plataforma");
  await staff.waitForURL(/\/painel/, { waitUntil: "commit" });
});

await step("funcionário registra venda pelo celular", async () => {
  await go(staff, `/movimentacoes/nova?produto=${productId}`);
  await staff.fill("#quantity", "2");
  await staff.getByRole("button", { name: "Registrar", exact: true }).click();
  await toast(staff, "Movimentação registrada.");
  await staff.screenshot({ path: OUT + "mobile-movimentacao.png" });
});

await step("funcionário desativado perde acesso imediatamente", async () => {
  await go(page, "/configuracoes/usuarios");
  await page.getByRole("button", { name: "Desativar" }).first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Desativar" }).click();
  await toast(page, /Acesso desativado/);
  await go(staff, "/produtos");
  await staff.waitForURL("**/comecar", { waitUntil: "commit" });
});
await staffCtx.close();

const { page: other, ctx: otherCtx } = await newPage(browser);
await step("isolamento: outra empresa não vê produto, pedido nem fornecedor", async () => {
  await signUp(other, "Carla Outra", otherEmail, `Outra Empresa ${stamp}`);
  // Com carregamento em streaming o status HTTP é 200; o que importa é o
  // conteúdo: a página "não encontrada" e nenhum dado da outra empresa.
  for (const path of [`/produtos/${productId}`, `/compras/${orderId}`, `/produtos/${productId}/editar`]) {
    await go(other, path);
    await other.getByText("Página não encontrada").waitFor();
    expect((await other.getByText("Filtro de óleo").count()) === 0, `${path} exibiu dados de outra empresa`);
  }
  await go(other, "/produtos");
  expect((await other.getByText("Filtro de óleo").count()) === 0, "produto de outra empresa listado");
  const exp = await other.request.get(`${BASE}/api/exportar/produtos`);
  const buf = await exp.body();
  expect(!buf.includes(Buffer.from("Filtro de")), "exportação vazou dados");
});
await otherCtx.close();

await step("LGPD: baixa os próprios dados", async () => {
  const res = await page.request.get(BASE + "/api/meus-dados");
  const json = await res.json();
  expect(json.conta.email === adminEmail && Array.isArray(json.empresas), "conteúdo inesperado");
});

await step("plataforma: acessível só para administradores da plataforma", async () => {
  await go(page, "/plataforma");
  await page.waitForURL(/\/painel/, { waitUntil: "commit" });
  psql(`insert into platform_admins (user_id) select id from auth.users where email='${adminEmail}'`);
  await go(page, "/plataforma");
  await page.getByText("Administração da plataforma").first().waitFor();
  await page.getByText(`Empresa E2E ${stamp}`).waitFor();
});

await step("tarefa de alertas recusa chamada sem segredo", async () => {
  const res = await page.request.post(BASE + "/api/tarefas/alertas");
  expect(res.status() === 401, `status ${res.status()}`);
});

await browser.close();
const failed = results.filter((r) => r[0] === "FAIL");
console.log(`\n${results.length - failed.length}/${results.length} cenários passaram.`);
console.log("JS errors:", JSON.stringify(jsErrors));
process.exit(failed.length || jsErrors.length ? 1 : 0);
