-- =============================================================================
-- 0400 · Compras: solicitações, pedidos, aprovação, envio e recebimento
-- =============================================================================

create type public.request_status as enum ('pending', 'approved', 'rejected', 'converted', 'canceled');
create type public.po_status as enum ('draft', 'pending_approval', 'approved', 'sent', 'partially_received', 'received', 'canceled');

create table public.purchase_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  product_id uuid not null references public.products (id),
  quantity numeric(14, 3) not null check (quantity > 0),
  needed_by date,
  reason text,
  source text not null default 'manual' check (source in ('manual', 'recommendation')),
  status public.request_status not null default 'pending',
  requested_by uuid references auth.users (id) on delete set null default auth.uid(),
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  purchase_order_id uuid,
  created_at timestamptz not null default now()
);
create index purchase_requests_company_idx on public.purchase_requests (company_id, status, created_at desc);

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  number integer not null,
  supplier_id uuid not null references public.suppliers (id),
  warehouse_id uuid not null references public.warehouses (id),
  status public.po_status not null default 'draft',
  expected_at date,
  notes text,
  total_amount numeric(16, 2) not null default 0,
  source text not null default 'manual' check (source in ('manual', 'recommendation')),
  created_by uuid references auth.users (id) on delete set null,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  sent_at timestamptz,
  received_at timestamptz,
  canceled_at timestamptz,
  cancel_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, number)
);
create index purchase_orders_company_idx on public.purchase_orders (company_id, status, created_at desc);
create index purchase_orders_supplier_idx on public.purchase_orders (supplier_id, status);

alter table public.purchase_requests
  add constraint purchase_requests_po_fk foreign key (purchase_order_id) references public.purchase_orders (id) on delete set null;

create table public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  order_id uuid not null references public.purchase_orders (id) on delete cascade,
  product_id uuid not null references public.products (id),
  quantity numeric(14, 3) not null check (quantity > 0),
  unit_price numeric(14, 4) not null check (unit_price >= 0),
  received_quantity numeric(14, 3) not null default 0 check (received_quantity >= 0),
  unique (order_id, product_id),
  check (received_quantity <= quantity)
);
create index purchase_order_items_product_idx on public.purchase_order_items (product_id);

create table public.purchase_receipts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  order_id uuid not null references public.purchase_orders (id) on delete cascade,
  notes text,
  received_by uuid references auth.users (id) on delete set null,
  received_at timestamptz not null default now()
);
create table public.purchase_receipt_items (
  receipt_id uuid not null references public.purchase_receipts (id) on delete cascade,
  item_id uuid not null references public.purchase_order_items (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  quantity numeric(14, 3) not null check (quantity > 0),
  primary key (receipt_id, item_id)
);

create trigger purchase_orders_touch before update on public.purchase_orders for each row execute function app.touch_updated_at();
create trigger purchase_orders_audit after insert or update or delete on public.purchase_orders for each row execute function app.audit();
create trigger purchase_requests_audit after insert or update on public.purchase_requests for each row execute function app.audit();
do $$
declare t text;
begin
  foreach t in array array['purchase_requests', 'purchase_orders', 'purchase_order_items', 'purchase_receipts'] loop
    execute format('create trigger %1$s_freeze_company before update on public.%1$s for each row execute function app.freeze_company_id()', t);
  end loop;
end $$;

-- Solicitações: produto precisa ser da mesma empresa.
create or replace function app.check_request_company()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.products where id = new.product_id and company_id = new.company_id) then
    raise exception 'Produto inválido.' using errcode = '23503';
  end if;
  return new;
end;
$$;
create trigger purchase_requests_same_company before insert or update on public.purchase_requests
  for each row execute function app.check_request_company();

-- -----------------------------------------------------------------------------
-- RLS: leitura por membros; escrita de pedidos somente pelas funções.
-- -----------------------------------------------------------------------------
alter table public.purchase_requests enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;
alter table public.purchase_receipts enable row level security;
alter table public.purchase_receipt_items enable row level security;

create policy pr_read on public.purchase_requests for select to authenticated using (app.is_member(company_id));
create policy pr_insert on public.purchase_requests for insert to authenticated
  with check (app.can_write(company_id, '{admin,manager,buyer,staff}') and status = 'pending' and requested_by = auth.uid()
              and decided_by is null and purchase_order_id is null);
create policy po_read on public.purchase_orders for select to authenticated using (app.is_member(company_id));
create policy poi_read on public.purchase_order_items for select to authenticated using (app.is_member(company_id));
create policy prc_read on public.purchase_receipts for select to authenticated using (app.is_member(company_id));
create policy prci_read on public.purchase_receipt_items for select to authenticated using (app.is_member(company_id));

-- -----------------------------------------------------------------------------
-- Funções de compras
-- -----------------------------------------------------------------------------
create or replace function app.recalc_po_total(p_order uuid)
returns void language sql security definer set search_path = '' as $$
  update public.purchase_orders o
     set total_amount = coalesce((select round(sum(quantity * unit_price), 2) from public.purchase_order_items where order_id = o.id), 0)
   where o.id = p_order;
$$;

-- Cria pedido de compra. p_items = [{"product_id": "...", "quantity": 10, "unit_price": 2.5}, ...]
-- p_request_ids: solicitações convertidas neste pedido (opcional).
create or replace function public.create_purchase_order(
  p_supplier uuid, p_warehouse uuid, p_items jsonb, p_expected_at date default null,
  p_notes text default null, p_source text default 'manual', p_request_ids uuid[] default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_id uuid;
  v_number integer;
  v_item jsonb;
  v_status public.po_status;
  v_role public.member_role;
  v_require boolean;
  v_price numeric;
begin
  select company_id into v_company from public.suppliers where id = p_supplier and active;
  if v_company is null then raise exception 'Fornecedor não encontrado.' using errcode = 'P0002'; end if;
  perform app.require_role(v_company, '{admin,manager,buyer}');
  perform app.require_feature(v_company, 'purchasing');
  if not exists (select 1 from public.warehouses where id = p_warehouse and company_id = v_company and active) then
    raise exception 'Depósito não encontrado.' using errcode = 'P0002';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Inclua ao menos um item no pedido.' using errcode = 'P0001';
  end if;

  perform set_config('app.trusted_context', 'on', true);
  update public.companies set po_sequence = po_sequence + 1 where id = v_company returning po_sequence, require_po_approval
    into v_number, v_require;
  select role into v_role from public.company_members where company_id = v_company and user_id = auth.uid();
  perform set_config('app.trusted_context', 'off', true);
  v_status := case when v_require and v_role = 'buyer' then 'pending_approval' else 'approved' end;

  insert into public.purchase_orders (company_id, number, supplier_id, warehouse_id, status, expected_at, notes, source,
                                      created_by, approved_by, approved_at)
  values (v_company, v_number, p_supplier, p_warehouse, v_status, p_expected_at, nullif(trim(coalesce(p_notes, '')), ''),
          coalesce(p_source, 'manual'), auth.uid(),
          case when v_status = 'approved' then auth.uid() end, case when v_status = 'approved' then now() end)
  returning id into v_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    if not exists (select 1 from public.products where id = (v_item ->> 'product_id')::uuid and company_id = v_company and active) then
      raise exception 'Produto inválido no pedido.' using errcode = 'P0001';
    end if;
    if coalesce((v_item ->> 'quantity')::numeric, 0) <= 0 then
      raise exception 'Quantidade inválida no pedido.' using errcode = 'P0001';
    end if;
    v_price := coalesce((v_item ->> 'unit_price')::numeric,
                        (select unit_price from public.supplier_products where supplier_id = p_supplier and product_id = (v_item ->> 'product_id')::uuid),
                        (select unit_cost from public.products where id = (v_item ->> 'product_id')::uuid));
    if v_price < 0 then raise exception 'Preço inválido no pedido.' using errcode = 'P0001'; end if;
    insert into public.purchase_order_items (company_id, order_id, product_id, quantity, unit_price)
    values (v_company, v_id, (v_item ->> 'product_id')::uuid, (v_item ->> 'quantity')::numeric, v_price)
    on conflict (order_id, product_id) do update set quantity = public.purchase_order_items.quantity + excluded.quantity;
  end loop;
  perform app.recalc_po_total(v_id);

  if p_request_ids is not null then
    update public.purchase_requests
       set status = 'converted', purchase_order_id = v_id, decided_by = auth.uid(), decided_at = now()
     where id = any (p_request_ids) and company_id = v_company and status in ('pending', 'approved');
  end if;
  return v_id;
end;
$$;

create or replace function public.approve_purchase_order(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_status public.po_status;
begin
  select company_id, status into v_company, v_status from public.purchase_orders where id = p_order for update;
  if v_company is null then raise exception 'Pedido não encontrado.' using errcode = 'P0002'; end if;
  perform app.require_role(v_company, '{admin,manager}');
  if v_status not in ('draft', 'pending_approval') then
    raise exception 'Este pedido não está aguardando aprovação.' using errcode = 'P0001';
  end if;
  update public.purchase_orders set status = 'approved', approved_by = auth.uid(), approved_at = now() where id = p_order;
end;
$$;

-- Envio ao fornecedor: marca a data de envio, base para medir o prazo real.
create or replace function public.send_purchase_order(p_order uuid, p_expected_at date default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_status public.po_status;
  v_supplier uuid;
  v_lead numeric;
begin
  select company_id, status, supplier_id into v_company, v_status, v_supplier from public.purchase_orders where id = p_order for update;
  if v_company is null then raise exception 'Pedido não encontrado.' using errcode = 'P0002'; end if;
  perform app.require_role(v_company, '{admin,manager,buyer}');
  if v_status <> 'approved' then
    raise exception 'Somente pedidos aprovados podem ser enviados ao fornecedor.' using errcode = 'P0001';
  end if;
  select coalesce(s.declared_lead_time_days, c.default_lead_time_days) into v_lead
    from public.suppliers s join public.companies c on c.id = s.company_id where s.id = v_supplier;
  update public.purchase_orders
     set status = 'sent', sent_at = now(),
         expected_at = coalesce(p_expected_at, expected_at, app.company_today(v_company) + ceil(v_lead)::integer)
   where id = p_order;
end;
$$;

create or replace function public.cancel_purchase_order(p_order uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_status public.po_status;
begin
  select company_id, status into v_company, v_status from public.purchase_orders where id = p_order for update;
  if v_company is null then raise exception 'Pedido não encontrado.' using errcode = 'P0002'; end if;
  perform app.require_role(v_company, '{admin,manager}');
  if v_status in ('received', 'canceled', 'partially_received') then
    raise exception 'Este pedido não pode mais ser cancelado.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Informe o motivo do cancelamento.' using errcode = 'P0001';
  end if;
  update public.purchase_orders set status = 'canceled', canceled_at = now(), cancel_reason = trim(p_reason) where id = p_order;
  update public.purchase_requests set status = 'approved', purchase_order_id = null where purchase_order_id = p_order;
end;
$$;

-- Recebimento parcial ou total. p_items = [{"item_id": "...", "quantity": 5}, ...]
create or replace function public.receive_purchase_order(p_order uuid, p_items jsonb, p_notes text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_order public.purchase_orders;
  v_receipt uuid;
  v_item jsonb;
  v_line public.purchase_order_items;
  v_qty numeric;
  v_any boolean := false;
begin
  select * into v_order from public.purchase_orders where id = p_order for update;
  if v_order.id is null then raise exception 'Pedido não encontrado.' using errcode = 'P0002'; end if;
  perform app.require_role(v_order.company_id, '{admin,manager,buyer,staff}');
  if v_order.status not in ('approved', 'sent', 'partially_received') then
    raise exception 'Este pedido não está disponível para recebimento.' using errcode = 'P0001';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Informe os itens recebidos.' using errcode = 'P0001';
  end if;

  insert into public.purchase_receipts (company_id, order_id, notes, received_by)
  values (v_order.company_id, p_order, nullif(trim(coalesce(p_notes, '')), ''), auth.uid())
  returning id into v_receipt;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item ->> 'quantity')::numeric, 0);
    continue when v_qty = 0;
    if v_qty < 0 then raise exception 'Quantidade recebida inválida.' using errcode = 'P0001'; end if;
    select * into v_line from public.purchase_order_items
     where id = (v_item ->> 'item_id')::uuid and order_id = p_order for update;
    if v_line.id is null then raise exception 'Item não pertence ao pedido.' using errcode = 'P0001'; end if;
    if v_line.received_quantity + v_qty > v_line.quantity then
      raise exception 'Quantidade recebida maior que a pendente do item.' using errcode = 'P0001';
    end if;
    update public.purchase_order_items set received_quantity = received_quantity + v_qty where id = v_line.id;
    insert into public.purchase_receipt_items (receipt_id, item_id, company_id, quantity)
    values (v_receipt, v_line.id, v_order.company_id, v_qty);
    perform app.apply_movement(v_order.company_id, v_line.product_id, v_order.warehouse_id, 'purchase_receipt', v_qty,
                               'Recebimento do pedido nº ' || v_order.number, v_line.unit_price, 'purchase_order', p_order, null);
    v_any := true;
  end loop;

  if not v_any then raise exception 'Informe ao menos uma quantidade recebida.' using errcode = 'P0001'; end if;

  update public.purchase_orders o
     set sent_at = coalesce(o.sent_at, o.approved_at, o.created_at),
         status = case when exists (select 1 from public.purchase_order_items i where i.order_id = o.id and i.received_quantity < i.quantity)
                       then 'partially_received'::public.po_status else 'received'::public.po_status end,
         received_at = case when exists (select 1 from public.purchase_order_items i where i.order_id = o.id and i.received_quantity < i.quantity)
                            then null else now() end
   where o.id = p_order;
  return v_receipt;
end;
$$;

-- Decisão sobre solicitação de compra.
create or replace function public.decide_purchase_request(p_request uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_status public.request_status;
begin
  select company_id, status into v_company, v_status from public.purchase_requests where id = p_request for update;
  if v_company is null then raise exception 'Solicitação não encontrada.' using errcode = 'P0002'; end if;
  perform app.require_role(v_company, '{admin,manager,buyer}');
  if v_status <> 'pending' then raise exception 'Esta solicitação já foi decidida.' using errcode = 'P0001'; end if;
  update public.purchase_requests
     set status = case when p_approve then 'approved'::public.request_status else 'rejected'::public.request_status end,
         decided_by = auth.uid(), decided_at = now()
   where id = p_request;
end;
$$;

-- Registro de cotação: atualiza a tabela de preços e grava o histórico.
create or replace function public.record_quote(
  p_supplier uuid, p_product uuid, p_unit_price numeric, p_lead_time_days numeric default null, p_min_order_qty numeric default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
begin
  select company_id into v_company from public.suppliers where id = p_supplier;
  if v_company is null then raise exception 'Fornecedor não encontrado.' using errcode = 'P0002'; end if;
  perform app.require_role(v_company, '{admin,manager,buyer}');
  if p_unit_price is null or p_unit_price < 0 then raise exception 'Preço inválido.' using errcode = 'P0001'; end if;
  perform set_config('app.price_source', 'cotacao', true);
  insert into public.supplier_products (company_id, supplier_id, product_id, unit_price, declared_lead_time_days, min_order_qty)
  values (v_company, p_supplier, p_product, p_unit_price, p_lead_time_days, coalesce(p_min_order_qty, 0))
  on conflict (supplier_id, product_id) do update
    set unit_price = excluded.unit_price,
        declared_lead_time_days = coalesce(excluded.declared_lead_time_days, public.supplier_products.declared_lead_time_days),
        min_order_qty = coalesce(p_min_order_qty, public.supplier_products.min_order_qty);
end;
$$;
