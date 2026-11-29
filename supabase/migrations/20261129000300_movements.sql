-- =============================================================================
-- 0300 · Movimentações de estoque (histórico imutável e auditável)
-- =============================================================================
-- O saldo (stock_levels) só muda por estas funções. Cada chamada grava uma
-- linha em stock_movements com usuário, data/hora do servidor, justificativa e
-- saldo resultante. Linhas de movimentação nunca são alteradas ou excluídas:
-- correções são feitas com novas movimentações (ex.: ajuste de inventário).
-- =============================================================================

create type public.movement_type as enum (
  'purchase_receipt',    -- entrada por recebimento de pedido de compra
  'manual_entry',        -- entrada avulsa de mercadoria
  'sale',                -- saída por venda
  'internal_use',        -- saída por consumo interno / produção
  'loss',                -- perda
  'damage',              -- avaria
  'customer_return',     -- devolução de cliente (entrada)
  'supplier_return',     -- devolução ao fornecedor (saída)
  'adjustment',          -- ajuste de inventário (contagem)
  'transfer_out',        -- transferência: saída do depósito de origem
  'transfer_in'          -- transferência: entrada no depósito de destino
);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  product_id uuid not null references public.products (id),
  warehouse_id uuid not null references public.warehouses (id),
  type public.movement_type not null,
  quantity numeric(14, 3) not null check (quantity <> 0),     -- com sinal: + entrada, - saída
  balance_after numeric(14, 3) not null,
  unit_cost numeric(14, 4),
  reason text,
  reference_type text,           -- purchase_order | transfer | import | api
  reference_id uuid,
  transfer_group uuid,
  source text not null default 'app',  -- app | import | api (integrações futuras)
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
create index stock_movements_product_idx on public.stock_movements (product_id, created_at desc);
create index stock_movements_company_idx on public.stock_movements (company_id, created_at desc);
create index stock_movements_company_type_idx on public.stock_movements (company_id, type, created_at desc);

create or replace function app.block_movement_changes()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Movimentações não podem ser alteradas ou excluídas. Registre um ajuste.' using errcode = '42501';
end;
$$;
create trigger stock_movements_immutable before update or delete on public.stock_movements
  for each row when (current_setting('app.allow_movement_purge', true) is distinct from 'on')
  execute function app.block_movement_changes();

alter table public.stock_movements enable row level security;
create policy movements_read on public.stock_movements for select to authenticated using (app.is_member(company_id));
-- Sem políticas de insert/update/delete: gravação somente pelas funções abaixo.

-- -----------------------------------------------------------------------------
-- Núcleo: aplica uma variação de saldo com bloqueio de linha (concorrência).
-- -----------------------------------------------------------------------------
create or replace function app.apply_movement(
  p_company uuid, p_product uuid, p_warehouse uuid, p_type public.movement_type,
  p_delta numeric, p_reason text, p_unit_cost numeric,
  p_reference_type text, p_reference_id uuid, p_transfer_group uuid, p_source text default 'app'
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_balance numeric;
  v_allow_negative boolean;
  v_total numeric;
  v_cost numeric;
  v_id uuid;
begin
  if not exists (select 1 from public.products where id = p_product and company_id = p_company) then
    raise exception 'Produto não encontrado.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.warehouses where id = p_warehouse and company_id = p_company and active) then
    raise exception 'Depósito não encontrado.' using errcode = 'P0002';
  end if;

  insert into public.stock_levels (company_id, product_id, warehouse_id)
  values (p_company, p_product, p_warehouse) on conflict do nothing;

  -- Bloqueia o produto inteiro (custo médio) e o saldo do depósito.
  select unit_cost into v_cost from public.products where id = p_product for update;
  select quantity into v_balance from public.stock_levels
   where product_id = p_product and warehouse_id = p_warehouse for update;

  select allow_negative_stock into v_allow_negative from public.companies where id = p_company;
  if v_balance + p_delta < 0 and not v_allow_negative then
    raise exception 'Saldo insuficiente: disponível % no depósito.', trim(to_char(v_balance, 'FM999999990.###')) using errcode = 'P0001';
  end if;

  -- Custo médio ponderado nas entradas com custo informado.
  if p_delta > 0 and p_unit_cost is not null and p_type in ('purchase_receipt', 'manual_entry') then
    select coalesce(sum(quantity), 0) into v_total from public.stock_levels where product_id = p_product;
    if v_total <= 0 then
      v_cost := p_unit_cost;
    else
      v_cost := round(((v_total * v_cost) + (p_delta * p_unit_cost)) / (v_total + p_delta), 4);
    end if;
    update public.products set unit_cost = v_cost where id = p_product;
  end if;

  update public.stock_levels set quantity = quantity + p_delta, updated_at = now()
   where product_id = p_product and warehouse_id = p_warehouse
  returning quantity into v_balance;

  insert into public.stock_movements (company_id, product_id, warehouse_id, type, quantity, balance_after,
                                      unit_cost, reason, reference_type, reference_id, transfer_group, source, created_by)
  values (p_company, p_product, p_warehouse, p_type, p_delta, v_balance,
          coalesce(p_unit_cost, v_cost), nullif(trim(coalesce(p_reason, '')), ''), p_reference_type, p_reference_id,
          p_transfer_group, p_source, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- API pública: registrar movimentação simples (entrada ou saída)
-- -----------------------------------------------------------------------------
create or replace function public.register_movement(
  p_product uuid, p_warehouse uuid, p_type public.movement_type, p_quantity numeric,
  p_reason text default null, p_unit_cost numeric default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_sign integer;
  v_roles public.member_role[];
begin
  select company_id into v_company from public.products where id = p_product;
  if v_company is null then raise exception 'Produto não encontrado.' using errcode = 'P0002'; end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Informe uma quantidade maior que zero.' using errcode = 'P0001';
  end if;

  case p_type
    when 'manual_entry' then v_sign := 1; v_roles := '{admin,manager,buyer}';
    when 'customer_return' then v_sign := 1; v_roles := '{admin,manager,buyer,staff}';
    when 'sale', 'internal_use' then v_sign := -1; v_roles := '{admin,manager,buyer,staff}';
    when 'loss', 'damage' then v_sign := -1; v_roles := '{admin,manager,staff}';
    when 'supplier_return' then v_sign := -1; v_roles := '{admin,manager,buyer}';
    else raise exception 'Use a função própria para este tipo de movimentação.' using errcode = 'P0001';
  end case;
  perform app.require_role(v_company, v_roles);

  if p_type in ('loss', 'damage', 'customer_return', 'supplier_return', 'manual_entry')
     and length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Informe a justificativa da movimentação.' using errcode = 'P0001';
  end if;
  if p_unit_cost is not null and p_unit_cost < 0 then
    raise exception 'Custo unitário inválido.' using errcode = 'P0001';
  end if;

  return app.apply_movement(v_company, p_product, p_warehouse, p_type, v_sign * p_quantity, p_reason,
                            case when p_type = 'manual_entry' then p_unit_cost end, null, null, null);
end;
$$;

-- Ajuste de inventário: informa a quantidade CONTADA; o sistema grava a diferença.
create or replace function public.adjust_inventory(
  p_product uuid, p_warehouse uuid, p_counted numeric, p_reason text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_current numeric;
begin
  select company_id into v_company from public.products where id = p_product;
  if v_company is null then raise exception 'Produto não encontrado.' using errcode = 'P0002'; end if;
  perform app.require_role(v_company, '{admin,manager}');
  if p_counted is null or p_counted < 0 then
    raise exception 'Quantidade contada inválida.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Informe a justificativa do ajuste.' using errcode = 'P0001';
  end if;
  select coalesce((select quantity from public.stock_levels where product_id = p_product and warehouse_id = p_warehouse), 0)
    into v_current;
  if p_counted = v_current then
    raise exception 'A quantidade contada é igual ao saldo atual. Nenhum ajuste necessário.' using errcode = 'P0001';
  end if;
  return app.apply_movement(v_company, p_product, p_warehouse, 'adjustment', p_counted - v_current, p_reason, null, null, null, null);
end;
$$;

-- Transferência entre depósitos (duas movimentações ligadas pelo mesmo grupo).
create or replace function public.transfer_stock(
  p_product uuid, p_from uuid, p_to uuid, p_quantity numeric, p_reason text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_group uuid := gen_random_uuid();
begin
  select company_id into v_company from public.products where id = p_product;
  if v_company is null then raise exception 'Produto não encontrado.' using errcode = 'P0002'; end if;
  perform app.require_role(v_company, '{admin,manager,staff}');
  if p_from = p_to then raise exception 'Escolha depósitos diferentes.' using errcode = 'P0001'; end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Informe uma quantidade maior que zero.' using errcode = 'P0001';
  end if;
  perform app.apply_movement(v_company, p_product, p_from, 'transfer_out', -p_quantity, p_reason, null, 'transfer', v_group, v_group);
  perform app.apply_movement(v_company, p_product, p_to, 'transfer_in', p_quantity, p_reason, null, 'transfer', v_group, v_group);
  return v_group;
end;
$$;

-- Saldo inicial (usado no cadastro do produto e na importação de planilhas).
create or replace function public.set_initial_stock(p_product uuid, p_warehouse uuid, p_quantity numeric, p_unit_cost numeric default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
begin
  select company_id into v_company from public.products where id = p_product;
  if v_company is null then raise exception 'Produto não encontrado.' using errcode = 'P0002'; end if;
  perform app.require_role(v_company, '{admin,manager}');
  if exists (select 1 from public.stock_movements where product_id = p_product) then
    raise exception 'O produto já possui movimentações. Use um ajuste de inventário.' using errcode = 'P0001';
  end if;
  if p_quantity is null or p_quantity <= 0 then return null; end if;
  return app.apply_movement(v_company, p_product, p_warehouse, 'manual_entry', p_quantity, 'Saldo inicial', p_unit_cost, null, null, null);
end;
$$;

-- Reserva de estoque (pedidos de venda em aberto, integrações futuras).
create or replace function public.set_reserved_quantity(p_product uuid, p_warehouse uuid, p_reserved numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
begin
  select company_id into v_company from public.products where id = p_product;
  if v_company is null then raise exception 'Produto não encontrado.' using errcode = 'P0002'; end if;
  perform app.require_role(v_company, '{admin,manager}');
  if p_reserved is null or p_reserved < 0 then raise exception 'Reserva inválida.' using errcode = 'P0001'; end if;
  insert into public.stock_levels (company_id, product_id, warehouse_id, reserved)
  values (v_company, p_product, p_warehouse, p_reserved)
  on conflict (product_id, warehouse_id) do update set reserved = excluded.reserved, updated_at = now();
  perform app.log(v_company, 'rpc:set_reserved_quantity', 'stock_levels', p_product::text,
                  jsonb_build_object('warehouse_id', p_warehouse, 'reserved', p_reserved));
end;
$$;
