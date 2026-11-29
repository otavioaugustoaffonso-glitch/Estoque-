-- =============================================================================
-- 0600 · Alertas (destinatários e fila de notificações) e administração SaaS
-- =============================================================================

create type public.alert_level as enum ('critical', 'urgent', 'attention');
create type public.notification_channel as enum ('email', 'whatsapp');

-- Quem recebe cada nível de alerta, por canal.
create table public.alert_recipients (
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  level public.alert_level not null,
  channel public.notification_channel not null,
  enabled boolean not null default true,
  primary key (company_id, user_id, level, channel)
);

-- Fila de envio. O envio real depende de um provedor configurado (ver docs).
-- Enquanto não houver provedor, as mensagens permanecem com status "pending".
create table public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  channel public.notification_channel not null,
  level public.alert_level not null,
  product_id uuid references public.products (id) on delete cascade,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  dedupe_key text not null,
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (dedupe_key)
);
create index notification_outbox_pending_idx on public.notification_outbox (status, created_at) where status = 'pending';

alter table public.alert_recipients enable row level security;
alter table public.notification_outbox enable row level security;

create policy alert_recipients_read on public.alert_recipients for select to authenticated
  using (app.is_member(company_id));
create policy alert_recipients_insert on public.alert_recipients for insert to authenticated
  with check (app.can_write(company_id, '{admin}')
              and exists (select 1 from public.company_members m where m.company_id = alert_recipients.company_id and m.user_id = alert_recipients.user_id));
create policy alert_recipients_update on public.alert_recipients for update to authenticated
  using (app.can_write(company_id, '{admin}')) with check (app.can_write(company_id, '{admin}'));
create policy alert_recipients_delete on public.alert_recipients for delete to authenticated
  using (app.can_write(company_id, '{admin}'));
create policy outbox_read on public.notification_outbox for select to authenticated
  using (app.has_role(company_id, '{admin}'));

-- Gera notificações (uma por produto/nível/destinatário/canal/dia).
-- Executada pelo agendador do servidor (service_role) ou por um administrador.
create or replace function public.enqueue_alert_notifications(p_company uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  if auth.role() <> 'service_role' then
    perform app.require_role(p_company, '{admin}');
  end if;
  with alerts as (
    select f.*, f.status::public.alert_level as level
      from public.product_forecast f
     where f.company_id = p_company and f.status in ('critical', 'urgent', 'attention')
  ), ins as (
    insert into public.notification_outbox (company_id, user_id, channel, level, product_id, payload, dedupe_key)
    select p_company, r.user_id, r.channel, a.level, a.product_id,
           jsonb_build_object('produto', a.name, 'codigo', a.internal_code, 'disponivel', a.available,
                              'consumo_diario', a.daily_consumption, 'dias_ate_acabar', a.days_until_stockout,
                              'prazo_fornecedor', a.lead_time_days, 'comprar_ate', a.order_by_date,
                              'quantidade_sugerida', a.recommended_qty, 'fornecedor', a.suggested_supplier_name),
           concat_ws(':', p_company, r.user_id, r.channel, a.level, a.product_id, app.company_today(p_company))
      from alerts a
      join public.alert_recipients r on r.company_id = p_company and r.level = a.level and r.enabled
      join public.company_members m on m.company_id = p_company and m.user_id = r.user_id and m.active
    on conflict (dedupe_key) do nothing
    returning 1
  )
  select count(*) into v_count from ins;
  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- Administração da plataforma (somente platform_admins)
-- -----------------------------------------------------------------------------
create or replace function public.platform_companies()
returns table (
  id uuid, name text, cnpj text, plan_id text, plan_name text, subscription_status public.subscription_status,
  trial_ends_at timestamptz, is_demo boolean, created_at timestamptz,
  users integer, products integer, movements_30d integer, purchase_orders_30d integer, last_activity_at timestamptz
) language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then
    raise exception 'Acesso restrito à administração da plataforma.' using errcode = '42501';
  end if;
  return query
  select c.id, c.name, c.cnpj, c.plan_id, p.name, c.subscription_status, c.trial_ends_at, c.is_demo, c.created_at,
         (select count(*)::integer from public.company_members m where m.company_id = c.id and m.active),
         (select count(*)::integer from public.products pr where pr.company_id = c.id and pr.active),
         (select count(*)::integer from public.stock_movements sm where sm.company_id = c.id and sm.created_at > now() - interval '30 days'),
         (select count(*)::integer from public.purchase_orders po where po.company_id = c.id and po.created_at > now() - interval '30 days'),
         (select max(a.created_at) from public.audit_log a where a.company_id = c.id)
    from public.companies c join public.plans p on p.id = c.plan_id
   order by c.created_at desc;
end;
$$;

create or replace function public.platform_summary()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then
    raise exception 'Acesso restrito à administração da plataforma.' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'companies', (select count(*) from public.companies where not is_demo),
      'active', (select count(*) from public.companies where subscription_status = 'active' and not is_demo),
      'trialing', (select count(*) from public.companies where subscription_status = 'trialing' and not is_demo),
      'past_due', (select count(*) from public.companies where subscription_status = 'past_due' and not is_demo),
      'canceled', (select count(*) from public.companies where subscription_status = 'canceled' and not is_demo),
      'users', (select count(distinct user_id) from public.company_members where active),
      'products', (select count(*) from public.products where active),
      'mrr_cents', (select coalesce(sum(p.price_cents), 0) from public.companies c join public.plans p on p.id = c.plan_id
                     where c.subscription_status in ('active', 'past_due') and not c.is_demo),
      'by_plan', (select coalesce(jsonb_object_agg(plan_id, n), '{}'::jsonb)
                    from (select plan_id, count(*) n from public.companies where not is_demo group by plan_id) t)
    )
  );
end;
$$;

-- Alteração de plano/assinatura pela plataforma (ou futuramente pelo webhook do gateway).
create or replace function public.platform_set_subscription(
  p_company uuid, p_plan text, p_status public.subscription_status, p_trial_ends_at timestamptz default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Acesso restrito à administração da plataforma.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.plans where id = p_plan) then
    raise exception 'Plano inválido.' using errcode = 'P0001';
  end if;
  perform set_config('app.trusted_context', 'on', true);
  update public.companies
     set plan_id = p_plan, subscription_status = p_status,
         trial_ends_at = case when p_status = 'trialing' then coalesce(p_trial_ends_at, trial_ends_at) else trial_ends_at end
   where id = p_company;
  insert into public.subscriptions (company_id, plan_id, status, current_period_start, canceled_at)
  values (p_company, p_plan, p_status, now(), case when p_status = 'canceled' then now() end);
end;
$$;

-- -----------------------------------------------------------------------------
-- LGPD: exportação dos dados pessoais do próprio usuário
-- -----------------------------------------------------------------------------
create or replace function public.export_my_data()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'perfil', (select to_jsonb(p) from public.profiles p where p.id = auth.uid()),
    'empresas', (select coalesce(jsonb_agg(jsonb_build_object('empresa', c.name, 'papel', m.role, 'ativo', m.active, 'desde', m.created_at)), '[]'::jsonb)
                   from public.company_members m join public.companies c on c.id = m.company_id where m.user_id = auth.uid()),
    'alertas', (select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from public.alert_recipients r where r.user_id = auth.uid()),
    'registros_de_auditoria', (select count(*) from public.audit_log a where a.actor_id = auth.uid())
  );
$$;

-- -----------------------------------------------------------------------------
-- Privilégios: nada para anon; funções internas fora do alcance da API.
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon, public;
revoke all on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated, service_role;
grant select on all tables in schema public to authenticated;
grant insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to authenticated, service_role;
-- O núcleo de movimentação só é chamado por outras funções (definer).
revoke execute on function app.apply_movement(uuid, uuid, uuid, public.movement_type, numeric, text, numeric, text, uuid, uuid, text)
  from authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on functions from anon, public;
