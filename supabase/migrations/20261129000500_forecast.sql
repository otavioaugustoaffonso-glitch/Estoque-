-- =============================================================================
-- 0500 · Motor de previsão e reposição + desempenho de fornecedores
-- =============================================================================
-- Todas as views usam security_invoker: o RLS das tabelas de origem continua
-- valendo, então cada usuário só enxerga as linhas da própria empresa.
--
-- Fórmulas (versão 1 — determinística):
--   consumo médio diário = demanda no período / dias considerados
--     demanda = vendas + consumo interno − devoluções de clientes
--     dias considerados = min(janela, dias desde o início do acompanhamento), mínimo 1
--   ponto de reposição    = consumo diário × prazo de reposição + estoque de segurança
--   posição de estoque    = disponível (físico − reservado) + pedidos em aberto
--   quantidade sugerida   = alvo − posição, arredondada ao lote mínimo do fornecedor
--     alvo = estoque máximo, ou (ponto de reposição + consumo × ciclo de revisão)
--
-- Classificação:
--   critical  : disponível ≤ 0, ou acaba antes da próxima entrega possível
--   urgent    : posição ≤ ponto de reposição
--   attention : posição ≤ ponto de reposição × (1 + margem) ou disponível ≤ mínimo
--   normal    : demais casos
-- =============================================================================

-- Desempenho de fornecedores com base nos pedidos efetivamente recebidos.
create view public.supplier_performance with (security_invoker = true) as
with done as (
  select o.supplier_id,
         extract(epoch from (o.received_at - o.sent_at)) / 86400.0 as lead_days,
         (o.received_at at time zone c.timezone)::date as received_day,
         o.expected_at,
         o.total_amount
    from public.purchase_orders o
    join public.companies c on c.id = o.company_id
   where o.status = 'received' and o.sent_at is not null and o.received_at is not null
)
select s.id as supplier_id,
       s.company_id,
       s.name,
       count(d.*)::integer as deliveries,
       round(avg(d.lead_days)::numeric, 1) as avg_real_lead_days,
       count(d.*) filter (where d.expected_at is not null and d.received_day <= d.expected_at)::integer as on_time_deliveries,
       count(d.*) filter (where d.expected_at is not null and d.received_day > d.expected_at)::integer as late_deliveries,
       round(avg(greatest(0, d.received_day - d.expected_at)) filter (where d.expected_at is not null)::numeric, 1) as avg_delay_days,
       -- Confiabilidade com suavização (prior de 70% equivalente a 2 entregas):
       -- evita que 1 entrega isolada gere 0% ou 100%.
       round(((count(d.*) filter (where d.expected_at is not null and d.received_day <= d.expected_at)) + 1.4)::numeric
             / (count(d.*) filter (where d.expected_at is not null) + 2), 4) as reliability,
       (select count(*) from public.purchase_orders o2
         where o2.supplier_id = s.id and o2.status in ('sent', 'partially_received')
           and o2.expected_at < app.company_today(s.company_id))::integer as late_open_orders,
       (select count(*) from public.purchase_orders o3
         where o3.supplier_id = s.id and o3.status in ('approved', 'sent', 'partially_received'))::integer as open_orders,
       coalesce(sum(d.total_amount), 0) as purchased_amount
  from public.suppliers s
  left join done d on d.supplier_id = s.id
 group by s.id;

-- Pontuação de cada fornecedor por produto: preço, prazo e confiabilidade.
create view public.supplier_product_scores with (security_invoker = true) as
with base as (
  select sp.company_id, sp.product_id, sp.supplier_id, s.name as supplier_name, sp.unit_price, sp.min_order_qty,
         sp.price_updated_at,
         coalesce(case when perf.deliveries > 0 then perf.avg_real_lead_days end,
                  sp.declared_lead_time_days, s.declared_lead_time_days, c.default_lead_time_days) as effective_lead_days,
         coalesce(sp.declared_lead_time_days, s.declared_lead_time_days) as declared_lead_days,
         perf.avg_real_lead_days,
         coalesce(perf.deliveries, 0) as deliveries,
         coalesce(perf.reliability, 0.7) as reliability,
         c.weight_price, c.weight_lead_time, c.weight_reliability
    from public.supplier_products sp
    join public.suppliers s on s.id = sp.supplier_id and s.active
    join public.companies c on c.id = sp.company_id
    left join public.supplier_performance perf on perf.supplier_id = sp.supplier_id
),
scored as (
  select b.*,
         case when b.unit_price <= 0 then 1
              else (min(b.unit_price) over w) / b.unit_price end as price_score,
         (greatest(min(b.effective_lead_days) over w, 0.5)) / greatest(b.effective_lead_days, 0.5) as lead_score
    from base b
  window w as (partition by b.product_id)
)
select s.company_id, s.product_id, s.supplier_id, s.supplier_name, s.unit_price, s.min_order_qty, s.price_updated_at,
       round(s.effective_lead_days::numeric, 1) as effective_lead_days, s.declared_lead_days, s.avg_real_lead_days,
       s.deliveries, s.reliability,
       round(s.price_score::numeric, 4) as price_score,
       round(s.lead_score::numeric, 4) as lead_score,
       round((s.weight_price * s.price_score + s.weight_lead_time * s.lead_score + s.weight_reliability * s.reliability)
             / nullif(s.weight_price + s.weight_lead_time + s.weight_reliability, 0), 4) as score,
       rank() over (partition by s.product_id
                    order by (s.weight_price * s.price_score + s.weight_lead_time * s.lead_score + s.weight_reliability * s.reliability) desc,
                             s.unit_price asc, s.supplier_name asc) as rank
  from scored s;

-- Previsão por produto.
create view public.product_forecast with (security_invoker = true) as
with stock as (
  select product_id, sum(quantity) as on_hand, sum(reserved) as reserved
    from public.stock_levels group by product_id
),
params as (
  select p.id as product_id,
         coalesce(p.forecast_window_days, c.forecast_window_days) as window_days,
         app.company_today(p.company_id) as today,
         c.attention_margin_pct, c.default_lead_time_days, c.review_cycle_days, c.timezone
    from public.products p join public.companies c on c.id = p.company_id
),
demand as (
  select m.product_id,
         sum(case when m.type in ('sale', 'internal_use', 'customer_return') then -m.quantity else 0 end) as consumed,
         sum(case when m.type in ('loss', 'damage') then -m.quantity else 0 end) as lost
    from public.stock_movements m
    join params pr on pr.product_id = m.product_id
   where m.created_at >= (pr.today - pr.window_days)::timestamp at time zone pr.timezone
   group by m.product_id
),
incoming as (
  select i.product_id,
         sum(i.quantity - i.received_quantity) as qty,
         min(o.expected_at) as next_expected_at
    from public.purchase_order_items i
    join public.purchase_orders o on o.id = i.order_id
   where o.status in ('approved', 'sent', 'partially_received') and i.quantity > i.received_quantity
   group by i.product_id
),
requested as (
  select product_id, sum(quantity) as qty
    from public.purchase_requests where status in ('pending', 'approved') group by product_id
),
best as (
  select * from public.supplier_product_scores where rank = 1
),
base as (
  select p.id as product_id, p.company_id, p.name, p.internal_code, p.sku, p.barcode, p.location, p.unit, p.category_id, p.active,
         p.min_stock, p.max_stock, p.safety_stock, p.unit_cost,
         coalesce(st.on_hand, 0) as on_hand,
         coalesce(st.reserved, 0) as reserved,
         coalesce(st.on_hand, 0) - coalesce(st.reserved, 0) as available,
         coalesce(inc.qty, 0) as on_order,
         inc.next_expected_at,
         coalesce(rq.qty, 0) as requested_qty,
         coalesce(d.consumed, 0) as consumed_in_window,
         coalesce(d.lost, 0) as lost_in_window,
         pr.window_days, pr.today, pr.attention_margin_pct, pr.review_cycle_days,
         least(pr.window_days, greatest(1, pr.today - (p.tracking_started_at at time zone pr.timezone)::date))::numeric as days_considered,
         p.consumption_mode, p.manual_daily_consumption,
         coalesce(p.lead_time_days, b.effective_lead_days, pr.default_lead_time_days) as lead_time_days,
         case when p.lead_time_days is not null then 'produto'
              when b.supplier_id is not null then 'fornecedor'
              else 'padrao_empresa' end as lead_time_source,
         b.supplier_id as suggested_supplier_id, b.supplier_name as suggested_supplier_name,
         b.unit_price as suggested_unit_price, coalesce(b.min_order_qty, 0) as min_order_qty, b.score as suggested_supplier_score
    from public.products p
    join params pr on pr.product_id = p.id
    left join stock st on st.product_id = p.id
    left join demand d on d.product_id = p.id
    left join incoming inc on inc.product_id = p.id
    left join requested rq on rq.product_id = p.id
    left join best b on b.product_id = p.id
),
rates as (
  select b.*,
         greatest(0, case
           when b.consumption_mode = 'manual' and b.manual_daily_consumption is not null then b.manual_daily_consumption
           when b.manual_daily_consumption is not null and b.days_considered < 14 and b.consumed_in_window = 0 then b.manual_daily_consumption
           else b.consumed_in_window / b.days_considered end) as daily_consumption,
         case
           when b.consumption_mode = 'manual' and b.manual_daily_consumption is not null then 'manual'
           when b.manual_daily_consumption is not null and b.days_considered < 14 and b.consumed_in_window = 0 then 'manual_inicial'
           else 'historico' end as consumption_source
    from base b
),
calc as (
  select r.*,
         r.available + r.on_order as stock_position,
         r.daily_consumption * r.lead_time_days + r.safety_stock as reorder_point,
         case when r.daily_consumption > 0 then r.available / r.daily_consumption end as days_until_stockout
    from rates r
),
classified as (
  select c.*,
         case
           when not c.active then 'inactive'
           when c.available <= 0 and (c.daily_consumption > 0 or c.min_stock > 0) then 'critical'
           when c.daily_consumption > 0 and c.days_until_stockout < c.lead_time_days
                -- Pedido atrasado (previsão já passou) é tratado como chegando amanhã, no mínimo.
                and (c.next_expected_at is null
                     or greatest(c.next_expected_at, c.today + 1) >= c.today + ceil(c.days_until_stockout)::integer
                     or c.stock_position <= c.reorder_point - c.safety_stock) then 'critical'
           when c.daily_consumption > 0 and c.stock_position <= c.reorder_point then 'urgent'
           when c.daily_consumption = 0 and c.min_stock > 0 and c.stock_position < c.min_stock then 'urgent'
           when c.daily_consumption > 0 and c.stock_position <= c.reorder_point * (1 + c.attention_margin_pct / 100.0) then 'attention'
           when c.available <= c.min_stock and c.min_stock > 0 then 'attention'
           else 'normal'
         end as status,
         coalesce(c.max_stock,
                  greatest(c.reorder_point + c.daily_consumption * c.review_cycle_days, c.min_stock)) as target_stock
    from calc c
)
select x.product_id, x.company_id, x.name, x.internal_code, x.sku, x.barcode, x.location, x.unit, x.category_id, x.active,
       x.min_stock, x.max_stock, x.safety_stock, x.unit_cost,
       x.on_hand, x.reserved, x.available, x.on_order, x.next_expected_at, x.requested_qty, x.stock_position,
       x.consumed_in_window, x.lost_in_window, x.window_days, round(x.days_considered, 1) as days_considered,
       round(x.daily_consumption, 4) as daily_consumption, x.consumption_source,
       round(x.lead_time_days, 1) as lead_time_days, x.lead_time_source,
       round(x.reorder_point, 3) as reorder_point,
       round(x.days_until_stockout, 1) as days_until_stockout,
       case when x.days_until_stockout is not null then x.today + floor(x.days_until_stockout)::integer end as stockout_date,
       x.status,
       case x.status when 'critical' then 1 when 'urgent' then 2 when 'attention' then 3 when 'normal' then 4 else 5 end as status_rank,
       -- Data recomendada de compra: quando a posição atinge o ponto de reposição.
       case
         when x.daily_consumption <= 0 then case when x.status in ('critical', 'urgent') then x.today end
         when x.stock_position <= x.reorder_point then x.today
         else x.today + floor((x.stock_position - x.reorder_point) / x.daily_consumption)::integer
       end as order_by_date,
       x.target_stock,
       case
         when x.status not in ('critical', 'urgent', 'attention') then 0
         when x.target_stock - x.stock_position <= 0 then 0
         when x.min_order_qty > 0 then ceil((x.target_stock - x.stock_position) / x.min_order_qty) * x.min_order_qty
         else ceil(x.target_stock - x.stock_position)
       end as recommended_qty,
       x.suggested_supplier_id, x.suggested_supplier_name, x.suggested_unit_price, x.suggested_supplier_score, x.min_order_qty,
       x.on_hand * x.unit_cost as stock_value
  from classified x;

-- Resumo do painel em uma única consulta.
create view public.company_dashboard with (security_invoker = true) as
select f.company_id,
       count(*) filter (where f.active) as active_products,
       coalesce(sum(f.stock_value) filter (where f.active), 0) as stock_value,
       count(*) filter (where f.active and f.min_stock > 0 and f.available < f.min_stock) as below_min,
       count(*) filter (where f.status = 'critical') as critical,
       count(*) filter (where f.status = 'urgent') as urgent,
       count(*) filter (where f.status = 'attention') as attention,
       count(*) filter (where f.recommended_qty > 0 and f.status in ('critical', 'urgent')) as recommended_purchases,
       coalesce(sum(f.recommended_qty * coalesce(f.suggested_unit_price, f.unit_cost))
                filter (where f.status in ('critical', 'urgent')), 0) as recommended_budget,
       coalesce(sum(f.recommended_qty * coalesce(f.suggested_unit_price, f.unit_cost))
                filter (where f.status in ('critical', 'urgent', 'attention')), 0) as budget_30d
  from public.product_forecast f
 group by f.company_id;
