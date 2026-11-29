-- =============================================================================
-- 0700 · Funções de relatório (SECURITY INVOKER: o RLS do usuário se aplica)
-- =============================================================================

create or replace function public.report_movement_daily(p_company uuid, p_from date, p_to date)
returns table (day date, entries_qty numeric, exits_qty numeric, entries_value numeric, exits_value numeric)
language sql stable security invoker set search_path = '' as $$
  with tz as (select timezone from public.companies where id = p_company),
  days as (select generate_series(p_from, p_to, interval '1 day')::date as day)
  select d.day,
         coalesce(sum(m.quantity) filter (where m.quantity > 0 and m.type not in ('transfer_in')), 0),
         coalesce(-sum(m.quantity) filter (where m.quantity < 0 and m.type not in ('transfer_out')), 0),
         coalesce(sum(m.quantity * coalesce(m.unit_cost, 0)) filter (where m.quantity > 0 and m.type not in ('transfer_in')), 0),
         coalesce(-sum(m.quantity * coalesce(m.unit_cost, 0)) filter (where m.quantity < 0 and m.type not in ('transfer_out')), 0)
    from days d
    left join public.stock_movements m
      on m.company_id = p_company
     and (m.created_at at time zone (select timezone from tz))::date = d.day
   group by d.day
   order by d.day;
$$;

-- Consumo e giro por produto no período.
create or replace function public.report_consumption(p_company uuid, p_from date, p_to date)
returns table (product_id uuid, name text, internal_code text, unit text, consumed numeric, consumed_value numeric,
               exits integer, on_hand numeric, turnover numeric)
language sql stable security invoker set search_path = '' as $$
  with tz as (select timezone from public.companies where id = p_company),
  agg as (
    select m.product_id,
           -sum(m.quantity) filter (where m.type in ('sale', 'internal_use')) as consumed,
           -sum(m.quantity * coalesce(m.unit_cost, 0)) filter (where m.type in ('sale', 'internal_use')) as consumed_value,
           count(*) filter (where m.type in ('sale', 'internal_use'))::integer as exits
      from public.stock_movements m
     where m.company_id = p_company
       and (m.created_at at time zone (select timezone from tz))::date between p_from and p_to
     group by m.product_id
  ),
  st as (select product_id, sum(quantity) q from public.stock_levels where company_id = p_company group by product_id)
  select p.id, p.name, p.internal_code, p.unit,
         coalesce(a.consumed, 0), coalesce(a.consumed_value, 0), coalesce(a.exits, 0), coalesce(st.q, 0),
         case when coalesce(st.q, 0) > 0 then round(coalesce(a.consumed, 0) / st.q, 2) end
    from public.products p
    left join agg a on a.product_id = p.id
    left join st on st.product_id = p.id
   where p.company_id = p_company and p.active
   order by coalesce(a.consumed_value, 0) desc, p.name;
$$;

-- Produtos parados: com saldo e sem saída há N dias.
create or replace function public.report_idle_products(p_company uuid, p_days integer)
returns table (product_id uuid, name text, internal_code text, unit text, on_hand numeric, stock_value numeric,
               last_exit_at timestamptz, days_idle integer)
language sql stable security invoker set search_path = '' as $$
  with st as (select product_id, sum(quantity) q from public.stock_levels where company_id = p_company group by product_id),
  last_exit as (
    select product_id, max(created_at) at from public.stock_movements
     where company_id = p_company and quantity < 0 and type not in ('transfer_out') group by product_id
  )
  select p.id, p.name, p.internal_code, p.unit, st.q, st.q * p.unit_cost, le.at,
         (extract(epoch from (now() - coalesce(le.at, p.tracking_started_at))) / 86400)::integer
    from public.products p
    join st on st.product_id = p.id and st.q > 0
    left join last_exit le on le.product_id = p.id
   where p.company_id = p_company and p.active
     and coalesce(le.at, p.tracking_started_at) < now() - make_interval(days => p_days)
   order by st.q * p.unit_cost desc;
$$;

create or replace function public.report_purchases_monthly(p_company uuid, p_months integer)
returns table (month date, orders integer, amount numeric, received_amount numeric)
language sql stable security invoker set search_path = '' as $$
  with tz as (select timezone from public.companies where id = p_company),
  months as (
    select (date_trunc('month', (now() at time zone (select timezone from tz))) - make_interval(months => g))::date as month
      from generate_series(0, greatest(p_months, 1) - 1) g
  )
  select mo.month,
         count(o.id)::integer,
         coalesce(sum(o.total_amount), 0),
         coalesce((select sum(i.received_quantity * i.unit_price) from public.purchase_order_items i
                    join public.purchase_orders o2 on o2.id = i.order_id
                   where o2.company_id = p_company and o2.status <> 'canceled'
                     and date_trunc('month', o2.created_at at time zone (select timezone from tz))::date = mo.month), 0)
    from months mo
    left join public.purchase_orders o
      on o.company_id = p_company and o.status <> 'canceled'
     and date_trunc('month', o.created_at at time zone (select timezone from tz))::date = mo.month
   group by mo.month
   order by mo.month;
$$;

-- Perdas e avarias no período.
create or replace function public.report_losses(p_company uuid, p_from date, p_to date)
returns table (product_id uuid, name text, unit text, type public.movement_type, quantity numeric, value numeric, occurrences integer)
language sql stable security invoker set search_path = '' as $$
  with tz as (select timezone from public.companies where id = p_company)
  select p.id, p.name, p.unit, m.type, -sum(m.quantity), -sum(m.quantity * coalesce(m.unit_cost, 0)), count(*)::integer
    from public.stock_movements m join public.products p on p.id = m.product_id
   where m.company_id = p_company and m.type in ('loss', 'damage')
     and (m.created_at at time zone (select timezone from tz))::date between p_from and p_to
   group by p.id, p.name, p.unit, m.type
   order by 6 desc;
$$;

-- Rupturas: saídas que zeraram o saldo de um depósito.
create or replace function public.report_stockouts(p_company uuid, p_from date, p_to date)
returns table (product_id uuid, name text, internal_code text, occurrences integer, last_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  with tz as (select timezone from public.companies where id = p_company)
  select p.id, p.name, p.internal_code, count(*)::integer, max(m.created_at)
    from public.stock_movements m join public.products p on p.id = m.product_id
   where m.company_id = p_company and m.quantity < 0 and m.balance_after <= 0
     and (m.created_at at time zone (select timezone from tz))::date between p_from and p_to
   group by p.id, p.name, p.internal_code
   order by 4 desc, 5 desc;
$$;

revoke all on function public.report_movement_daily(uuid, date, date) from public, anon;
revoke all on function public.report_consumption(uuid, date, date) from public, anon;
revoke all on function public.report_idle_products(uuid, integer) from public, anon;
revoke all on function public.report_purchases_monthly(uuid, integer) from public, anon;
revoke all on function public.report_losses(uuid, date, date) from public, anon;
revoke all on function public.report_stockouts(uuid, date, date) from public, anon;
grant execute on function public.report_movement_daily(uuid, date, date), public.report_consumption(uuid, date, date),
  public.report_idle_products(uuid, integer), public.report_purchases_monthly(uuid, integer),
  public.report_losses(uuid, date, date), public.report_stockouts(uuid, date, date) to authenticated, service_role;
