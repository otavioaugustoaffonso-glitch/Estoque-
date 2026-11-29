#!/usr/bin/env node
// =============================================================================
// Ambiente de DEMONSTRAÇÃO — cria uma empresa fictícia marcada como is_demo,
// com 90 dias de histórico simulado (vendas, compras, recebimentos).
//
// NUNCA rode contra o banco de produção. Use um projeto Supabase separado.
//
// Uso:
//   DATABASE_URL=postgres://... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
//   DEMO_EMAIL=demo@exemplo.com DEMO_PASSWORD=... node scripts/demo/seed-demo.mjs
// =============================================================================
import postgres from "postgres";
import { createClient } from "@supabase/supabase-js";

const { DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
const DEMO_EMAIL = (process.env.DEMO_EMAIL ?? "demo@exemplo.com").toLowerCase();
const DEMO_PASSWORD = process.env.DEMO_PASSWORD;
if (!DATABASE_URL || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !DEMO_PASSWORD) {
  console.error("Defina DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e DEMO_PASSWORD.");
  process.exit(1);
}
if (process.env.APP_ENV === "production") {
  console.error("Recusado: APP_ENV=production.");
  process.exit(1);
}

// Gerador pseudoaleatório determinístico (resultados reproduzíveis).
let seed = 20261129;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = (a) => a[Math.floor(rand() * a.length)];

const sql = postgres(DATABASE_URL, { onnotice: () => {}, prepare: false });
const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function ensureUser() {
  const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const found = list?.users.find((u) => u.email === DEMO_EMAIL);
  if (found) return found.id;
  const { data, error } = await admin.auth.admin.createUser({
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: "Usuário Demonstração" },
  });
  if (error) throw error;
  return data.user.id;
}

const SUPPLIERS = [
  { name: "Distribuidora Rota Sul (fictícia)", cnpj: "00000000000191", lead: 5, jitter: [0, 2], contact: "Contato Comercial", email: "vendas@rotasul.example" },
  { name: "Autopeças Horizonte (fictícia)", cnpj: "00000000000272", lead: 8, jitter: [-1, 5], contact: "Atendimento", email: "pedidos@horizonte.example" },
  { name: "Importadora Atlas (fictícia)", cnpj: "00000000000353", lead: 15, jitter: [0, 8], contact: "Comercial", email: "contato@atlas.example" },
  { name: "Lubrificantes Vale (fictícia)", cnpj: "00000000000434", lead: 4, jitter: [0, 1], contact: "SAC", email: "sac@vale.example" },
];

const CATEGORIES = ["Filtros", "Lubrificantes", "Freios", "Correias e tensores", "Elétrica", "Suspensão", "Insumos de oficina"];

// [nome, categoria, unidade, consumo médio/dia, custo, fornecedores (índices), cenário]
const PRODUCTS = [
  ["Filtro de óleo FO-210", "Filtros", "un", 10, 18.9, [0, 1], "urgente"],
  ["Filtro de ar FA-118", "Filtros", "un", 4, 32.5, [0, 1], "normal"],
  ["Filtro de combustível FC-77", "Filtros", "un", 2.5, 41.0, [1, 2], "critico"],
  ["Filtro de cabine FCB-03", "Filtros", "un", 1.8, 27.4, [0], "normal"],
  ["Óleo 5W30 sintético 1L", "Lubrificantes", "L", 22, 34.9, [3, 0], "atencao"],
  ["Óleo 15W40 mineral 1L", "Lubrificantes", "L", 9, 21.5, [3], "normal"],
  ["Fluido de freio DOT4 500mL", "Lubrificantes", "un", 3, 19.8, [3, 1], "atencao"],
  ["Aditivo de radiador 1L", "Lubrificantes", "L", 2, 16.2, [3], "normal"],
  ["Pastilha de freio dianteira PD-45", "Freios", "jogo", 2.2, 89.0, [1, 2], "critico"],
  ["Disco de freio ventilado DV-280", "Freios", "un", 0.8, 156.0, [2], "normal"],
  ["Lona de freio traseira LT-12", "Freios", "jogo", 0.6, 74.5, [1], "parado"],
  ["Correia dentada CD-129", "Correias e tensores", "un", 1.2, 68.0, [1, 2], "urgente"],
  ["Tensor da correia TC-55", "Correias e tensores", "un", 0.7, 112.0, [2], "normal"],
  ["Correia poly-V 6PK1200", "Correias e tensores", "un", 1.0, 45.9, [1], "normal"],
  ["Bateria 60Ah", "Elétrica", "un", 0.9, 459.0, [2, 1], "atencao"],
  ["Lâmpada H4 12V", "Elétrica", "un", 3.5, 14.9, [0, 1], "normal"],
  ["Vela de ignição VI-20", "Elétrica", "un", 6, 22.0, [0, 1], "normal"],
  ["Amortecedor dianteiro AD-310", "Suspensão", "un", 0.5, 289.0, [2], "normal"],
  ["Bieleta estabilizadora BE-08", "Suspensão", "un", 0.9, 58.0, [1, 2], "urgente"],
  ["Pano industrial (rolo)", "Insumos de oficina", "rolo", 1.5, 39.0, [0], "normal"],
  ["Desengraxante 5L", "Insumos de oficina", "un", 0.6, 64.0, [0, 3], "normal"],
  ["Luva nitrílica (caixa 100)", "Insumos de oficina", "cx", 0.8, 48.0, [0], "normal"],
  ["Kit embreagem KE-200", "Suspensão", "kit", 0.15, 720.0, [2], "parado"],
  ["Junta do cabeçote JC-16", "Insumos de oficina", "un", 0.3, 96.0, [1], "normal"],
];

async function main() {
  const userId = await ensureUser();
  await sql.begin(async (tx) => {
    // Remove a demonstração anterior (somente empresas is_demo deste usuário).
    await tx`select set_config('app.allow_movement_purge', 'on', true)`;
    await tx`delete from public.companies where is_demo and created_by = ${userId}`;

    const [company] = await tx`
      insert into public.companies (name, legal_name, is_demo, created_by, plan_id, subscription_status, trial_ends_at)
      values ('Oficina Modelo (demonstração)', 'Empresa fictícia para demonstração', true, ${userId}, 'profissional', 'active', null)
      returning id`;
    const cid = company.id;
    await tx`update public.profiles set full_name = 'Usuário Demonstração', privacy_version = '2026-11-29', privacy_accepted_at = now() where id = ${userId}`;
    await tx`insert into public.company_members (company_id, user_id, role) values (${cid}, ${userId}, 'admin')`;
    await tx`insert into public.subscriptions (company_id, plan_id, status, current_period_start) values (${cid}, 'profissional', 'active', now())`;
    const [wh] = await tx`insert into public.warehouses (company_id, name, code, is_default) values (${cid}, 'Depósito principal', 'PRINCIPAL', true) returning id`;
    await tx`insert into public.warehouses (company_id, name, code) values (${cid}, 'Balcão da loja', 'LOJA')`;

    const cats = {};
    for (const c of CATEGORIES) {
      const [r] = await tx`insert into public.categories (company_id, name) values (${cid}, ${c}) returning id`;
      cats[c] = r.id;
    }
    const sups = [];
    for (const s of SUPPLIERS) {
      const [r] = await tx`
        insert into public.suppliers (company_id, name, cnpj, contact_name, email, phone, declared_lead_time_days)
        values (${cid}, ${s.name}, ${s.cnpj}, ${s.contact}, ${s.email}, '(00) 0000-0000', ${s.lead}) returning id`;
      sups.push({ ...s, id: r.id });
    }

    const DAYS = 90;
    const now = Date.now();
    const at = (dayAgo, hour) => new Date(now - dayAgo * 86400000 + (hour - 12) * 3600000).toISOString();
    let poNumber = 0;

    for (let i = 0; i < PRODUCTS.length; i++) {
      const [name, cat, unit, mean, cost, supIdx, scenario] = PRODUCTS[i];
      const main = sups[supIdx[0]];
      const lead = main.lead;
      const safety = Math.ceil(mean * Math.max(2, lead * 0.4));
      const min = Math.ceil(mean * 3);
      const [p] = await tx`
        insert into public.products (company_id, name, internal_code, sku, category_id, unit, min_stock, safety_stock, unit_cost,
                                     location, tracking_started_at, created_by, created_at)
        values (${cid}, ${name}, ${"P" + String(i + 1).padStart(4, "0")}, ${"SKU-" + (1000 + i)}, ${cats[cat]}, ${unit}, ${min}, ${safety},
                ${cost}, ${"Corredor " + pick(["A", "B", "C"]) + "-" + (1 + Math.floor(rand() * 8))}, ${at(DAYS, 8)}, ${userId}, ${at(DAYS, 8)})
        returning id`;
      for (const [k, si] of supIdx.entries()) {
        const price = +(cost * (k === 0 ? 1 : 0.94 + rand() * 0.12)).toFixed(2);
        await tx`insert into public.supplier_products (company_id, supplier_id, product_id, unit_price, declared_lead_time_days, min_order_qty)
                 values (${cid}, ${sups[si].id}, ${p.id}, ${price}, ${sups[si].lead}, ${mean >= 5 ? 10 : 0})`;
      }

      // Simulação diária
      let stock = Math.ceil(mean * (lead + 35));
      const moves = [{ type: "manual_entry", q: stock, day: DAYS, hour: 8, reason: "Saldo inicial", cost }];
      let open = null; // { qty, arriveDay, sentDay, expectedDay, number }
      const orders = [];
      const stopReorderAt = scenario === "critico" ? 40 : scenario === "urgente" ? 6 : scenario === "atencao" ? 3 : -1;
      for (let d = DAYS - 1; d >= 1; d--) {
        if (open && open.arriveDay === d) {
          stock += open.qty;
          moves.push({ type: "purchase_receipt", q: open.qty, day: d, hour: 10, reason: `Recebimento do pedido nº ${open.number}`, cost, po: open });
          open.receivedDay = d;
          open = null;
        }
        const factor = scenario === "parado" && d < 70 ? 0 : 0.55 + rand() * 0.9;
        let sale = Math.round(mean * factor * 10) / 10;
        if (unit === "un" || unit === "jogo" || unit === "kit" || unit === "cx" || unit === "rolo") sale = Math.round(sale);
        sale = Math.min(sale, stock);
        if (sale > 0) {
          stock -= sale;
          moves.push({ type: rand() < 0.82 ? "sale" : "internal_use", q: -sale, day: d, hour: 9 + Math.floor(rand() * 8) });
        }
        if (rand() < 0.015 && stock > 2) {
          stock -= 1;
          moves.push({ type: pick(["loss", "damage"]), q: -1, day: d, hour: 17, reason: pick(["Embalagem danificada no recebimento", "Item avariado no manuseio", "Divergência na conferência"]) });
        }
        const rop = mean * lead + safety;
        if (!open && stock <= rop && d > stopReorderAt && scenario !== "parado") {
          const [jmin, jmax] = main.jitter;
          const real = Math.max(1, lead + jmin + Math.floor(rand() * (jmax - jmin + 1)));
          poNumber++;
          open = { qty: Math.ceil(mean * 30 / 10) * 10 || 10, sentDay: d, expectedDay: d - lead, arriveDay: d - real, number: poNumber, supplier: main };
          orders.push(open);
        }
      }

      // Grava movimentações com saldo resultante
      let bal = 0;
      for (const m of moves) {
        bal += m.q;
        await tx`
          insert into public.stock_movements (company_id, product_id, warehouse_id, type, quantity, balance_after, unit_cost, reason,
                                              reference_type, created_by, created_at)
          values (${cid}, ${p.id}, ${wh.id}, ${m.type}, ${m.q}, ${bal}, ${m.cost ?? cost}, ${m.reason ?? null},
                  ${m.po ? "purchase_order" : null}, ${userId}, ${at(m.day, m.hour)})`;
      }
      await tx`insert into public.stock_levels (company_id, product_id, warehouse_id, quantity) values (${cid}, ${p.id}, ${wh.id}, ${bal})`;

      for (const o of orders) {
        const received = o.receivedDay !== undefined;
        const status = received ? "received" : "sent";
        const expected = new Date(now - o.expectedDay * 86400000).toISOString().slice(0, 10);
        const [po] = await tx`
          insert into public.purchase_orders (company_id, number, supplier_id, warehouse_id, status, expected_at, total_amount, created_by,
                                              approved_by, approved_at, sent_at, received_at, created_at)
          values (${cid}, ${o.number}, ${o.supplier.id}, ${wh.id}, ${status}, ${expected}, ${o.qty * cost}, ${userId}, ${userId},
                  ${at(o.sentDay, 9)}, ${at(o.sentDay, 10)}, ${received ? at(o.receivedDay, 10) : null}, ${at(o.sentDay, 9)})
          returning id`;
        await tx`insert into public.purchase_order_items (company_id, order_id, product_id, quantity, unit_price, received_quantity)
                 values (${cid}, ${po.id}, ${p.id}, ${o.qty}, ${cost}, ${received ? o.qty : 0})`;
      }
    }
    await tx`update public.companies set po_sequence = ${poNumber} where id = ${cid}`;
    await tx`insert into public.alert_recipients (company_id, user_id, level, channel) values (${cid}, ${userId}, 'critical', 'email'), (${cid}, ${userId}, 'urgent', 'email')`;
    console.log(`Empresa de demonstração criada (${PRODUCTS.length} produtos, ${poNumber} pedidos). Usuário: ${DEMO_EMAIL}`);
  });
  await sql.end();
}

main().catch(async (e) => {
  console.error(e);
  await sql.end();
  process.exit(1);
});
