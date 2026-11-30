import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, asService, asUser, createProduct, expectDbError, setupCompany, sql } from "./helpers";

afterAll(async () => {
  await sql.end();
});

/** Cria histórico de consumo no passado (como se o sistema estivesse em uso). */
async function seedDailySales(productId: string, warehouseId: string, companyId: string, perDay: number, days: number) {
  await sql`update public.products set tracking_started_at = now() - make_interval(days => ${days}) where id = ${productId}`;
  await sql`
    insert into public.stock_movements (company_id, product_id, warehouse_id, type, quantity, balance_after, reason, created_at)
    select ${companyId}, ${productId}, ${warehouseId}, 'sale', ${-perDay}, 0, 'histórico de teste', now() - make_interval(days => d)
      from generate_series(1, ${days}) d`;
}

async function forecast(userId: string, productId: string) {
  const [f] = await asUser(userId, (tx) => tx`select * from public.product_forecast where product_id = ${productId}`);
  return f;
}

describe("perfis de acesso", () => {
  let C: Awaited<ReturnType<typeof setupCompany>>;
  let staff: string, buyer: string, manager: string;
  let product: string;

  beforeAll(async () => {
    C = await setupCompany("Empresa Perfis");
    staff = await addMember(C.companyId, "staff");
    buyer = await addMember(C.companyId, "buyer");
    manager = await addMember(C.companyId, "manager");
    product = await createProduct(C.admin, C.companyId, { name: "Luva" });
    await asUser(C.admin, (tx) => tx`select public.register_movement(${product}, ${C.warehouseId}, 'manual_entry', 20, 'Compra avulsa', 1)`);
  });

  it("funcionário não cadastra produto", async () => {
    await expectDbError(createProduct(staff, C.companyId), /row-level security/);
  });

  it("funcionário registra venda mas não ajusta inventário", async () => {
    await asUser(staff, (tx) => tx`select public.register_movement(${product}, ${C.warehouseId}, 'sale', 2)`);
    await expectDbError(
      asUser(staff, (tx) => tx`select public.adjust_inventory(${product}, ${C.warehouseId}, 5, 'contagem')`),
      /permissão/,
    );
  });

  it("comprador cria pedido que aguarda aprovação; gerente aprova", async () => {
    const supplier = await asUser(buyer, async (tx) => {
      const [s] = await tx`insert into public.suppliers (company_id, name) values (${C.companyId}, 'Forn Perfis') returning id`;
      return s.id as string;
    });
    const orderId = await asUser(buyer, async (tx) => {
      const [r] = await tx`select public.create_purchase_order(${supplier}, ${C.warehouseId}, ${tx.json([{ product_id: product, quantity: 10, unit_price: 1.5 }])}) as id`;
      return r.id as string;
    });
    const [o] = await sql`select status, total_amount from public.purchase_orders where id = ${orderId}`;
    expect(o.status).toBe("pending_approval");
    expect(Number(o.total_amount)).toBe(15);
    await expectDbError(asUser(buyer, (tx) => tx`select public.approve_purchase_order(${orderId})`), /permissão/);
    await asUser(manager, (tx) => tx`select public.approve_purchase_order(${orderId})`);
    const [o2] = await sql`select status from public.purchase_orders where id = ${orderId}`;
    expect(o2.status).toBe("approved");
  });

  it("empresa mantém ao menos um administrador e ninguém altera o próprio acesso", async () => {
    await expectDbError(
      asUser(C.admin, (tx) => tx`update public.company_members set role = 'staff' where user_id = ${C.admin} and company_id = ${C.companyId}`),
      /próprio acesso/,
    );
    await expectDbError(
      sql`update public.company_members set active = false where user_id = ${C.admin} and company_id = ${C.companyId}`,
      /ao menos um administrador/,
    );
  });

  it("apenas administrador vê auditoria e gerencia membros", async () => {
    const logsStaff = await asUser(staff, (tx) => tx`select id from public.audit_log`);
    expect(logsStaff.length).toBe(0);
    const logsAdmin = await asUser(C.admin, (tx) => tx`select id from public.audit_log where company_id = ${C.companyId}`);
    expect(logsAdmin.length).toBeGreaterThan(0);
    const res = await asUser(manager, (tx) => tx`update public.company_members set role = 'admin' where user_id = ${staff}`);
    expect(res.count).toBe(0);
  });
});

describe("movimentações", () => {
  let C: Awaited<ReturnType<typeof setupCompany>>;
  let product: string;

  beforeAll(async () => {
    C = await setupCompany("Empresa Movimentos");
    product = await createProduct(C.admin, C.companyId, { name: "Cabo" });
  });

  it("atualiza o saldo, registra usuário e saldo resultante", async () => {
    await asUser(C.admin, async (tx) => {
      await tx`select public.register_movement(${product}, ${C.warehouseId}, 'manual_entry', 100, 'Compra inicial', 10)`;
      await tx`select public.register_movement(${product}, ${C.warehouseId}, 'sale', 30)`;
    });
    const [lvl] = await sql`select quantity from public.stock_levels where product_id = ${product}`;
    expect(Number(lvl.quantity)).toBe(70);
    const moves = await sql`select type, quantity, balance_after, created_by from public.stock_movements where product_id = ${product} order by created_at`;
    expect(moves.map((m) => Number(m.balance_after))).toEqual([100, 70]);
    expect(moves[1].created_by).toBe(C.admin);
  });

  it("bloqueia saldo negativo", async () => {
    await expectDbError(
      asUser(C.admin, (tx) => tx`select public.register_movement(${product}, ${C.warehouseId}, 'sale', 1000)`),
      /Saldo insuficiente/,
    );
  });

  it("exige justificativa para perdas", async () => {
    await expectDbError(
      asUser(C.admin, (tx) => tx`select public.register_movement(${product}, ${C.warehouseId}, 'loss', 1)`),
      /justificativa/,
    );
  });

  it("calcula custo médio ponderado nas entradas", async () => {
    // 70 un a 10,00 + 30 un a 20,00 = 13,00
    await asUser(C.admin, (tx) => tx`select public.register_movement(${product}, ${C.warehouseId}, 'manual_entry', 30, 'Reposição', 20)`);
    const [p] = await sql`select unit_cost from public.products where id = ${product}`;
    expect(Number(p.unit_cost)).toBe(13);
  });

  it("ajuste de inventário grava a diferença contada", async () => {
    await asUser(C.admin, (tx) => tx`select public.adjust_inventory(${product}, ${C.warehouseId}, 95, 'Contagem mensal')`);
    const [m] = await sql`select quantity, balance_after from public.stock_movements where product_id = ${product} and type = 'adjustment'`;
    expect(Number(m.quantity)).toBe(-5);
    expect(Number(m.balance_after)).toBe(95);
  });

  it("transfere entre depósitos", async () => {
    const wh2 = await asUser(C.admin, async (tx) => {
      const [w] = await tx`insert into public.warehouses (company_id, name, code) values (${C.companyId}, 'Loja', 'LOJA') returning id`;
      return w.id as string;
    });
    await asUser(C.admin, (tx) => tx`select public.transfer_stock(${product}, ${C.warehouseId}, ${wh2}, 15, 'Abastecer loja')`);
    const levels = await sql`select warehouse_id, quantity from public.stock_levels where product_id = ${product}`;
    const byWh = Object.fromEntries(levels.map((l) => [l.warehouse_id, Number(l.quantity)]));
    expect(byWh[C.warehouseId]).toBe(80);
    expect(byWh[wh2]).toBe(15);
  });

  it("histórico é imutável", async () => {
    await expectDbError(sql`update public.stock_movements set quantity = 1 where product_id = ${product}`, /não podem ser alteradas/);
    await expectDbError(sql`delete from public.stock_movements where product_id = ${product}`, /não podem ser alteradas/);
  });

  it("produto só com saldo inicial (cadastro errado) pode ser excluído", async () => {
    const wrong = await createProduct(C.admin, C.companyId, { name: "Cadastro errado" });
    await asUser(C.admin, (tx) => tx`select public.set_initial_stock(${wrong}, ${C.warehouseId}, 10, 1)`);
    const [r] = await asUser(C.admin, (tx) => tx`select public.delete_or_archive_product(${wrong}) as r`);
    expect(r.r).toBe("deleted");
    const [c] = await sql`select count(*)::int n from public.stock_movements where product_id = ${wrong}`;
    expect(c.n).toBe(0);
    // A trava de histórico continua valendo fora da exclusão.
    await expectDbError(sql`delete from public.stock_movements where product_id = ${product}`, /não podem ser alteradas/);
  });

  it("exclusão controlada arquiva produto com histórico e exclui produto sem histórico", async () => {
    const empty = await createProduct(C.admin, C.companyId, { name: "Sem uso" });
    const [r1] = await asUser(C.admin, (tx) => tx`select public.delete_or_archive_product(${empty}) as r`);
    expect(r1.r).toBe("deleted");
    const [r2] = await asUser(C.admin, (tx) => tx`select public.delete_or_archive_product(${product}) as r`);
    expect(r2.r).toBe("archived");
  });
});

describe("motor de previsão", () => {
  let C: Awaited<ReturnType<typeof setupCompany>>;
  let supplierFast: string, supplierCheap: string;

  beforeAll(async () => {
    C = await setupCompany("Empresa Previsão");
    [supplierFast, supplierCheap] = await asUser(C.admin, async (tx) => {
      const [a] = await tx`insert into public.suppliers (company_id, name, declared_lead_time_days) values (${C.companyId}, 'Rápido', 7) returning id`;
      const [b] = await tx`insert into public.suppliers (company_id, name, declared_lead_time_days) values (${C.companyId}, 'Barato', 20) returning id`;
      return [a.id as string, b.id as string];
    });
  });

  it("exemplo do filtro de óleo: ponto de reposição 100 e alerta URGENTE", async () => {
    const p = await createProduct(C.admin, C.companyId, { name: "Filtro de óleo", safety_stock: 30, lead_time_days: 7 });
    await seedDailySales(p, C.warehouseId, C.companyId, 10, 30);
    await sql`insert into public.stock_levels (company_id, product_id, warehouse_id, quantity) values (${C.companyId}, ${p}, ${C.warehouseId}, 100)`;
    const f = await forecast(C.admin, p);
    expect(Number(f.daily_consumption)).toBe(10);
    expect(Number(f.reorder_point)).toBe(100);
    expect(Number(f.days_until_stockout)).toBe(10);
    expect(f.status).toBe("urgent");
    // alvo = ponto de reposição + consumo × ciclo (30 dias) = 400 → sugerir 300
    expect(Number(f.recommended_qty)).toBe(300);
  });

  it("CRÍTICO quando acaba antes da próxima entrega; pedidos em aberto evitam compra duplicada", async () => {
    const p = await createProduct(C.admin, C.companyId, { name: "Correia", safety_stock: 10, lead_time_days: 10, max_stock: 300 });
    await seedDailySales(p, C.warehouseId, C.companyId, 10, 30);
    await sql`insert into public.stock_levels (company_id, product_id, warehouse_id, quantity) values (${C.companyId}, ${p}, ${C.warehouseId}, 50)`;
    let f = await forecast(C.admin, p);
    expect(f.status).toBe("critical");
    expect(Number(f.recommended_qty)).toBe(250);

    // Pedido em aberto de 250 com entrega antes de acabar: não recomenda de novo.
    await asUser(C.admin, async (tx) => {
      await tx`insert into public.supplier_products (company_id, supplier_id, product_id, unit_price) values (${C.companyId}, ${supplierFast}, ${p}, 5)`;
      const [r] = await tx`select public.create_purchase_order(${supplierFast}, ${C.warehouseId}, ${tx.json([{ product_id: p, quantity: 250 }])}) as id`;
      await tx`select public.send_purchase_order(${r.id}, (now() + interval '3 days')::date)`;
    });
    f = await forecast(C.admin, p);
    expect(Number(f.on_order)).toBe(250);
    expect(Number(f.stock_position)).toBe(300);
    expect(f.status).toBe("normal");
    expect(Number(f.recommended_qty)).toBe(0);
  });

  it("reservas reduzem o disponível", async () => {
    const p = await createProduct(C.admin, C.companyId, { name: "Óleo", min_stock: 10 });
    await asUser(C.admin, async (tx) => {
      await tx`select public.register_movement(${p}, ${C.warehouseId}, 'manual_entry', 20, 'Entrada', 1)`;
      await tx`select public.set_reserved_quantity(${p}, ${C.warehouseId}, 15)`;
    });
    const f = await forecast(C.admin, p);
    expect(Number(f.available)).toBe(5);
    expect(f.status).toBe("urgent");
  });

  it("recomenda o fornecedor com melhor combinação, não só o mais barato", async () => {
    const p = await createProduct(C.admin, C.companyId, { name: "Rolamento" });
    await asUser(C.admin, async (tx) => {
      await tx`insert into public.supplier_products (company_id, supplier_id, product_id, unit_price) values (${C.companyId}, ${supplierFast}, ${p}, 10.5)`;
      await tx`insert into public.supplier_products (company_id, supplier_id, product_id, unit_price) values (${C.companyId}, ${supplierCheap}, ${p}, 10)`;
    });
    const scores = await asUser(C.admin, (tx) => tx`select supplier_id, rank from public.supplier_product_scores where product_id = ${p} order by rank`);
    expect(scores[0].supplier_id).toBe(supplierFast);
  });

  it("recebimento parcial e total atualiza estoque, status e prazo real do fornecedor", async () => {
    const p = await createProduct(C.admin, C.companyId, { name: "Junta" });
    const orderId = await asUser(C.admin, async (tx) => {
      await tx`insert into public.supplier_products (company_id, supplier_id, product_id, unit_price) values (${C.companyId}, ${supplierCheap}, ${p}, 4)`;
      const [r] = await tx`select public.create_purchase_order(${supplierCheap}, ${C.warehouseId}, ${tx.json([{ product_id: p, quantity: 100 }])}) as id`;
      await tx`select public.send_purchase_order(${r.id})`;
      return r.id as string;
    });
    // Simula que o pedido foi enviado há 12 dias.
    await sql`update public.purchase_orders set sent_at = now() - interval '12 days', expected_at = (now() - interval '2 days')::date where id = ${orderId}`;
    const [item] = await sql`select id from public.purchase_order_items where order_id = ${orderId}`;

    await asUser(C.admin, (tx) => tx`select public.receive_purchase_order(${orderId}, ${tx.json([{ item_id: item.id, quantity: 40 }])})`);
    let [o] = await sql`select status from public.purchase_orders where id = ${orderId}`;
    expect(o.status).toBe("partially_received");
    let f = await forecast(C.admin, p);
    expect(Number(f.on_hand)).toBe(40);
    expect(Number(f.on_order)).toBe(60);

    await expectDbError(
      asUser(C.admin, (tx) => tx`select public.receive_purchase_order(${orderId}, ${tx.json([{ item_id: item.id, quantity: 61 }])})`),
      /maior que a pendente/,
    );
    await asUser(C.admin, (tx) => tx`select public.receive_purchase_order(${orderId}, ${tx.json([{ item_id: item.id, quantity: 60 }])})`);
    [o] = await sql`select status, received_at from public.purchase_orders where id = ${orderId}`;
    expect(o.status).toBe("received");
    f = await forecast(C.admin, p);
    expect(Number(f.on_hand)).toBe(100);
    expect(Number(f.on_order)).toBe(0);

    const [perf] = await asUser(C.admin, (tx) => tx`select * from public.supplier_performance where supplier_id = ${supplierCheap}`);
    expect(perf.deliveries).toBe(1);
    expect(Number(perf.avg_real_lead_days)).toBe(12);
    expect(perf.late_deliveries).toBe(1);
  });
});

describe("planos e assinatura", () => {
  it("respeita limite de produtos do plano Básico", async () => {
    const C = await setupCompany("Empresa Básica");
    await asService((tx) => tx`select public.platform_set_subscription(${C.companyId}, 'basico', 'active')`);
    await sql`update public.plans set max_products = 2 where id = 'basico'`;
    try {
      await createProduct(C.admin, C.companyId);
      await createProduct(C.admin, C.companyId);
      await expectDbError(createProduct(C.admin, C.companyId), /Limite de 2 produtos/);
      // Básico não inclui gestão de compras
      const s = await asUser(C.admin, async (tx) => (await tx`insert into public.suppliers (company_id, name) values (${C.companyId}, 'F') returning id`)[0].id);
      const [p] = await sql`select id from public.products where company_id = ${C.companyId} limit 1`;
      await expectDbError(
        asUser(C.admin, (tx) => tx`select public.create_purchase_order(${s}, ${C.warehouseId}, ${tx.json([{ product_id: p.id, quantity: 1 }])})`),
        /não incluído no plano/,
      );
    } finally {
      await sql`update public.plans set max_products = 300 where id = 'basico'`;
    }
  });

  it("assinatura cancelada deixa a empresa somente leitura", async () => {
    const C = await setupCompany("Empresa Cancelada");
    const p = await createProduct(C.admin, C.companyId);
    await asService((tx) => tx`select public.platform_set_subscription(${C.companyId}, 'profissional', 'canceled')`);
    await expectDbError(
      asUser(C.admin, (tx) => tx`select public.register_movement(${p}, ${C.warehouseId}, 'manual_entry', 1, 'teste', 1)`),
      /somente para leitura/,
    );
    const rows = await asUser(C.admin, (tx) => tx`select id from public.products where id = ${p}`);
    expect(rows.length).toBe(1);
  });

  it("alertas geram notificações uma única vez por dia", async () => {
    const C = await setupCompany("Empresa Alertas");
    await createProduct(C.admin, C.companyId, { name: "Sem saldo", min_stock: 5 });
    await asUser(C.admin, (tx) => tx`insert into public.alert_recipients (company_id, user_id, level, channel) values (${C.companyId}, ${C.admin}, 'critical', 'email')`);
    const [a] = await asUser(C.admin, (tx) => tx`select public.enqueue_alert_notifications(${C.companyId}) as n`);
    const [b] = await asUser(C.admin, (tx) => tx`select public.enqueue_alert_notifications(${C.companyId}) as n`);
    expect(a.n).toBe(1);
    expect(b.n).toBe(0);
  });
});
