-- =============================================================================
-- 0200 · Catálogo: depósitos, categorias, produtos, saldos e fornecedores
-- =============================================================================

create table public.warehouses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  code text not null check (length(trim(code)) between 1 and 30),
  is_default boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, code)
);
create unique index warehouses_one_default on public.warehouses (company_id) where is_default;

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now()
);
create unique index categories_name_key on public.categories (company_id, lower(name));

create type public.consumption_mode as enum ('auto', 'manual');

create table public.products (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 160),
  internal_code text not null check (length(trim(internal_code)) between 1 and 60),
  sku text,
  barcode text,
  category_id uuid references public.categories (id) on delete set null,
  description text,
  unit text not null default 'un' check (length(unit) between 1 and 12),
  min_stock numeric(14, 3) not null default 0 check (min_stock >= 0),
  max_stock numeric(14, 3) check (max_stock is null or max_stock >= 0),
  safety_stock numeric(14, 3) not null default 0 check (safety_stock >= 0),
  location text,
  unit_cost numeric(14, 4) not null default 0 check (unit_cost >= 0),
  -- Parâmetros individuais do motor de previsão (null = usa o padrão da empresa/fornecedor)
  lead_time_days numeric(6, 1) check (lead_time_days is null or lead_time_days >= 0),
  forecast_window_days integer check (forecast_window_days is null or forecast_window_days between 7 and 730),
  consumption_mode public.consumption_mode not null default 'auto',
  manual_daily_consumption numeric(14, 4) check (manual_daily_consumption is null or manual_daily_consumption >= 0),
  tracking_started_at timestamptz not null default now(),
  active boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, internal_code),
  check (max_stock is null or max_stock >= min_stock)
);
create unique index products_sku_key on public.products (company_id, sku) where sku is not null;
create index products_barcode_idx on public.products (company_id, barcode) where barcode is not null;
create index products_company_active_idx on public.products (company_id, active, name);
create index products_category_idx on public.products (category_id);

comment on column public.products.manual_daily_consumption is
  'Consumo médio diário informado. Usado no modo manual, ou no modo automático enquanto houver menos de 14 dias de histórico.';

-- Saldo por produto e depósito. Alterado SOMENTE pelas funções de movimentação.
create table public.stock_levels (
  company_id uuid not null references public.companies (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  warehouse_id uuid not null references public.warehouses (id),
  quantity numeric(14, 3) not null default 0,
  reserved numeric(14, 3) not null default 0 check (reserved >= 0),
  updated_at timestamptz not null default now(),
  primary key (product_id, warehouse_id)
);
create index stock_levels_company_idx on public.stock_levels (company_id);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 160),
  cnpj text,
  contact_name text,
  phone text,
  email text,
  declared_lead_time_days numeric(6, 1) check (declared_lead_time_days is null or declared_lead_time_days >= 0),
  notes text,
  active boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index suppliers_cnpj_key on public.suppliers (company_id, cnpj) where cnpj is not null;
create index suppliers_company_idx on public.suppliers (company_id, active, name);

-- Vínculo produto × fornecedor com preço e prazo informados (tabela de preços).
create table public.supplier_products (
  company_id uuid not null references public.companies (id) on delete cascade,
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  unit_price numeric(14, 4) not null check (unit_price >= 0),
  declared_lead_time_days numeric(6, 1) check (declared_lead_time_days is null or declared_lead_time_days >= 0),
  supplier_sku text,
  min_order_qty numeric(14, 3) not null default 0 check (min_order_qty >= 0),
  price_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (supplier_id, product_id)
);
create index supplier_products_product_idx on public.supplier_products (product_id);

-- Histórico de preços (registro de cotações e reajustes)
create table public.supplier_price_history (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies (id) on delete cascade,
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  unit_price numeric(14, 4) not null,
  lead_time_days numeric(6, 1),
  source text not null default 'cotacao',  -- cotacao | pedido | cadastro
  recorded_by uuid references auth.users (id) on delete set null,
  recorded_at timestamptz not null default now()
);
create index supplier_price_history_idx on public.supplier_price_history (product_id, supplier_id, recorded_at desc);

-- -----------------------------------------------------------------------------
-- Integridade entre empresas: impede referências cruzadas entre tenants.
-- -----------------------------------------------------------------------------
create or replace function app.check_same_company()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'products' then
    if new.category_id is not null and not exists (
      select 1 from public.categories where id = new.category_id and company_id = new.company_id) then
      raise exception 'Categoria inválida.' using errcode = '23503';
    end if;
  elsif tg_table_name = 'supplier_products' then
    if not exists (select 1 from public.suppliers where id = new.supplier_id and company_id = new.company_id)
       or not exists (select 1 from public.products where id = new.product_id and company_id = new.company_id) then
      raise exception 'Fornecedor ou produto inválido.' using errcode = '23503';
    end if;
  end if;
  return new;
end;
$$;
create trigger products_same_company before insert or update on public.products
  for each row execute function app.check_same_company();
create trigger supplier_products_same_company before insert or update on public.supplier_products
  for each row execute function app.check_same_company();

-- company_id não pode ser trocado depois de criado.
create or replace function app.freeze_company_id()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.company_id <> old.company_id then
    raise exception 'Não é permitido mover registros entre empresas.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Limite de produtos do plano.
create or replace function app.guard_product_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_max integer;
begin
  if tg_op = 'INSERT' or (new.active and not old.active) then
    select p.max_products into v_max from public.companies c join public.plans p on p.id = c.plan_id where c.id = new.company_id;
    if v_max is not null and (select count(*) from public.products where company_id = new.company_id and active) >= v_max then
      raise exception 'Limite de % produtos ativos do plano atingido. Faça upgrade do plano.', v_max using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
create trigger products_limit before insert or update of active on public.products
  for each row execute function app.guard_product_limit();

create or replace function app.record_price_history()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.unit_price is distinct from old.unit_price
     or new.declared_lead_time_days is distinct from old.declared_lead_time_days then
    new.price_updated_at := now();
    insert into public.supplier_price_history (company_id, supplier_id, product_id, unit_price, lead_time_days, source, recorded_by)
    values (new.company_id, new.supplier_id, new.product_id, new.unit_price, new.declared_lead_time_days,
            coalesce(nullif(current_setting('app.price_source', true), ''), case when tg_op = 'INSERT' then 'cadastro' else 'cotacao' end),
            auth.uid());
  end if;
  return new;
end;
$$;
create trigger supplier_products_price_history before insert or update on public.supplier_products
  for each row execute function app.record_price_history();

do $$
declare t text;
begin
  foreach t in array array['warehouses', 'categories', 'products', 'stock_levels', 'suppliers', 'supplier_products'] loop
    execute format('create trigger %1$s_freeze_company before update on public.%1$s for each row execute function app.freeze_company_id()', t);
  end loop;
  foreach t in array array['warehouses', 'categories', 'products', 'suppliers', 'supplier_products'] loop
    execute format('create trigger %1$s_audit after insert or update or delete on public.%1$s for each row execute function app.audit()', t);
  end loop;
end $$;
create trigger products_touch before update on public.products for each row execute function app.touch_updated_at();
create trigger suppliers_touch before update on public.suppliers for each row execute function app.touch_updated_at();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.warehouses enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.stock_levels enable row level security;
alter table public.suppliers enable row level security;
alter table public.supplier_products enable row level security;
alter table public.supplier_price_history enable row level security;

create policy warehouses_read on public.warehouses for select to authenticated using (app.is_member(company_id));
create policy warehouses_write on public.warehouses for insert to authenticated with check (app.can_write(company_id, '{admin,manager}'));
create policy warehouses_update on public.warehouses for update to authenticated
  using (app.can_write(company_id, '{admin,manager}')) with check (app.can_write(company_id, '{admin,manager}'));

create policy categories_read on public.categories for select to authenticated using (app.is_member(company_id));
create policy categories_insert on public.categories for insert to authenticated with check (app.can_write(company_id, '{admin,manager}'));
create policy categories_update on public.categories for update to authenticated
  using (app.can_write(company_id, '{admin,manager}')) with check (app.can_write(company_id, '{admin,manager}'));
create policy categories_delete on public.categories for delete to authenticated using (app.can_write(company_id, '{admin,manager}'));

create policy products_read on public.products for select to authenticated using (app.is_member(company_id));
create policy products_insert on public.products for insert to authenticated with check (app.can_write(company_id, '{admin,manager}'));
create policy products_update on public.products for update to authenticated
  using (app.can_write(company_id, '{admin,manager}')) with check (app.can_write(company_id, '{admin,manager}'));

create policy stock_levels_read on public.stock_levels for select to authenticated using (app.is_member(company_id));

create policy suppliers_read on public.suppliers for select to authenticated using (app.is_member(company_id));
create policy suppliers_insert on public.suppliers for insert to authenticated with check (app.can_write(company_id, '{admin,manager,buyer}'));
create policy suppliers_update on public.suppliers for update to authenticated
  using (app.can_write(company_id, '{admin,manager,buyer}')) with check (app.can_write(company_id, '{admin,manager,buyer}'));

create policy supplier_products_read on public.supplier_products for select to authenticated using (app.is_member(company_id));
create policy supplier_products_insert on public.supplier_products for insert to authenticated with check (app.can_write(company_id, '{admin,manager,buyer}'));
create policy supplier_products_update on public.supplier_products for update to authenticated
  using (app.can_write(company_id, '{admin,manager,buyer}')) with check (app.can_write(company_id, '{admin,manager,buyer}'));
create policy supplier_products_delete on public.supplier_products for delete to authenticated using (app.can_write(company_id, '{admin,manager,buyer}'));

create policy price_history_read on public.supplier_price_history for select to authenticated using (app.is_member(company_id));

-- Exclusão controlada: remove se nunca foi movimentado/comprado; caso contrário arquiva.
create or replace function public.delete_or_archive_product(p_product uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
begin
  select company_id into v_company from public.products where id = p_product;
  if v_company is null then raise exception 'Produto não encontrado.' using errcode = 'P0002'; end if;
  perform app.require_role(v_company, '{admin,manager}');
  if exists (select 1 from public.stock_movements where product_id = p_product)
     or exists (select 1 from public.purchase_order_items where product_id = p_product) then
    update public.products set active = false where id = p_product;
    return 'archived';
  end if;
  delete from public.stock_levels where product_id = p_product;
  delete from public.products where id = p_product;
  return 'deleted';
end;
$$;
