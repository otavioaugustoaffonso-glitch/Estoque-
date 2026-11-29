-- =============================================================================
-- 0100 · Multiempresa (tenancy), planos, perfis de acesso e auditoria
-- =============================================================================
-- Conceitos:
--   * Cada empresa contratante é um "tenant" (tabela companies).
--   * Usuários (auth.users do Supabase) participam de uma ou mais empresas via
--     company_members, com um papel (admin, manager, buyer, staff).
--   * Administradores da plataforma (equipe do SaaS) ficam em platform_admins.
--   * Todo acesso a dados de empresa passa por Row Level Security usando as
--     funções do esquema "app" (não exposto pela API).
-- =============================================================================

create extension if not exists pgcrypto;
create schema if not exists app;
grant usage on schema app to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
create type public.member_role as enum ('admin', 'manager', 'buyer', 'staff');
create type public.subscription_status as enum ('trialing', 'active', 'past_due', 'canceled');

-- -----------------------------------------------------------------------------
-- Planos comerciais
-- -----------------------------------------------------------------------------
create table public.plans (
  id text primary key,
  name text not null,
  description text not null default '',
  price_cents integer not null check (price_cents >= 0),
  currency text not null default 'BRL',
  max_products integer,           -- null = ilimitado
  max_users integer,
  max_warehouses integer,
  features jsonb not null default '{}'::jsonb,
  sort_order integer not null default 0,
  active boolean not null default true
);

comment on column public.plans.features is
  'Recursos liberados: forecast, supplier_compare, purchasing, advanced_reports, api_access, multi_warehouse';

-- Preços marcados como PROVISÓRIOS até a definição comercial.
insert into public.plans (id, name, description, price_cents, max_products, max_users, max_warehouses, features, sort_order) values
  ('basico', 'Básico', 'Controle de estoque e alertas de estoque mínimo.', 14900, 300, 3, 1,
   '{"forecast": false, "supplier_compare": false, "purchasing": false, "advanced_reports": false, "api_access": false, "multi_warehouse": false}', 1),
  ('profissional', 'Profissional', 'Previsão inteligente, comparação de fornecedores e gestão de compras.', 39900, 3000, 10, 3,
   '{"forecast": true, "supplier_compare": true, "purchasing": true, "advanced_reports": true, "api_access": false, "multi_warehouse": true}', 2),
  ('empresarial', 'Empresarial', 'Limites ampliados, integrações e recursos administrativos.', 99900, null, null, null,
   '{"forecast": true, "supplier_compare": true, "purchasing": true, "advanced_reports": true, "api_access": true, "multi_warehouse": true}', 3);

-- -----------------------------------------------------------------------------
-- Perfis de usuário (dados públicos do usuário dentro do SaaS)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  phone text,
  privacy_version text,
  privacy_accepted_at timestamptz,
  deletion_requested_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Empresas (tenants)
-- -----------------------------------------------------------------------------
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  legal_name text,
  cnpj text,
  plan_id text not null references public.plans (id) default 'profissional',
  subscription_status public.subscription_status not null default 'trialing',
  trial_ends_at timestamptz default (now() + interval '14 days'),
  is_demo boolean not null default false,
  timezone text not null default 'America/Sao_Paulo',
  -- Parâmetros do motor de previsão (configuráveis por empresa)
  forecast_window_days integer not null default 90 check (forecast_window_days between 7 and 730),
  attention_margin_pct numeric(5, 2) not null default 25 check (attention_margin_pct between 0 and 200),
  default_lead_time_days numeric(6, 1) not null default 7 check (default_lead_time_days >= 0),
  review_cycle_days integer not null default 30 check (review_cycle_days between 1 and 365),
  weight_price numeric(4, 3) not null default 0.40,
  weight_lead_time numeric(4, 3) not null default 0.30,
  weight_reliability numeric(4, 3) not null default 0.30,
  allow_negative_stock boolean not null default false,
  require_po_approval boolean not null default true,
  po_sequence integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index companies_cnpj_key on public.companies (cnpj) where cnpj is not null and is_demo = false;

create table public.company_members (
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null default 'staff',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  primary key (company_id, user_id)
);
create index company_members_user_idx on public.company_members (user_id) where active;

-- Histórico de assinaturas. Preparado para gateway de pagamento (provider/provider_ref).
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  plan_id text not null references public.plans (id),
  status public.subscription_status not null,
  provider text,               -- ex.: 'stripe', 'asaas', 'pagarme' (não configurado)
  provider_customer_id text,
  provider_subscription_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  canceled_at timestamptz,
  created_at timestamptz not null default now()
);
create index subscriptions_company_idx on public.subscriptions (company_id, created_at desc);

create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Auditoria (somente inserção, nunca alterada)
-- -----------------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  company_id uuid references public.companies (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,           -- insert | update | delete | rpc:<nome>
  entity text not null,
  entity_id text,
  changes jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_company_idx on public.audit_log (company_id, created_at desc);

-- -----------------------------------------------------------------------------
-- Funções de autorização (esquema app, SECURITY DEFINER, search_path vazio)
-- -----------------------------------------------------------------------------
create or replace function app.is_member(p_company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.company_members m
    where m.company_id = p_company and m.user_id = auth.uid() and m.active
  );
$$;

create or replace function app.has_role(p_company uuid, p_roles public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.company_members m
    where m.company_id = p_company and m.user_id = auth.uid() and m.active and m.role = any (p_roles)
  );
$$;

create or replace function app.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins a where a.user_id = auth.uid());
$$;

-- Empresa com assinatura vigente pode gravar dados; cancelada/expirada fica somente leitura.
create or replace function app.company_writable(p_company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.companies c
    where c.id = p_company
      and (c.subscription_status in ('active', 'past_due')
           or (c.subscription_status = 'trialing' and (c.trial_ends_at is null or c.trial_ends_at > now())))
  );
$$;

create or replace function app.can_write(p_company uuid, p_roles public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select app.has_role(p_company, p_roles) and app.company_writable(p_company);
$$;

create or replace function app.has_feature(p_company uuid, p_feature text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((p.features ->> p_feature)::boolean, false)
  from public.companies c join public.plans p on p.id = c.plan_id
  where c.id = p_company;
$$;

create or replace function app.shares_company(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.company_members a
    join public.company_members b on b.company_id = a.company_id
    where a.user_id = auth.uid() and a.active and b.user_id = p_user
  );
$$;

-- Exige papel e assinatura vigente; usada dentro das RPCs de negócio.
create or replace function app.require_role(p_company uuid, p_roles public.member_role[])
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sessão expirada. Entre novamente.' using errcode = '28000';
  end if;
  if not app.has_role(p_company, p_roles) then
    raise exception 'Você não tem permissão para esta ação.' using errcode = '42501';
  end if;
  if not app.company_writable(p_company) then
    raise exception 'A assinatura desta empresa não está ativa. O acesso está somente para leitura.' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function app.require_feature(p_company uuid, p_feature text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.has_feature(p_company, p_feature) then
    raise exception 'Recurso não incluído no plano atual da empresa.' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function app.company_today(p_company uuid)
returns date language sql stable security definer set search_path = '' as $$
  select (now() at time zone coalesce((select timezone from public.companies where id = p_company), 'America/Sao_Paulo'))::date;
$$;

-- -----------------------------------------------------------------------------
-- Gatilhos genéricos
-- -----------------------------------------------------------------------------
create or replace function app.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Auditoria automática: registra quem alterou o quê (somente campos alterados).
create or replace function app.audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_id text;
  v_changes jsonb;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
begin
  if tg_table_name = 'companies' then
    v_company := coalesce(v_new ->> 'id', v_old ->> 'id')::uuid;
  else
    v_company := coalesce(v_new ->> 'company_id', v_old ->> 'company_id')::uuid;
  end if;
  v_id := coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'user_id', v_old ->> 'user_id');
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.key, jsonb_build_object('de', v_old -> n.key, 'para', n.value))
      into v_changes
      from jsonb_each(v_new) n
     where n.key not in ('updated_at') and (v_old -> n.key) is distinct from n.value;
    if v_changes is null then return new; end if;
  elsif tg_op = 'INSERT' then
    v_changes := v_new;
  else
    v_changes := v_old;
  end if;
  insert into public.audit_log (company_id, actor_id, action, entity, entity_id, changes)
  values (v_company, auth.uid(), lower(tg_op), tg_table_name, v_id, v_changes);
  return coalesce(new, old);
end;
$$;

create or replace function app.log(p_company uuid, p_action text, p_entity text, p_entity_id text, p_changes jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (company_id, actor_id, action, entity, entity_id, changes)
  values (p_company, auth.uid(), p_action, p_entity, p_entity_id, p_changes);
$$;

create trigger companies_touch before update on public.companies for each row execute function app.touch_updated_at();
create trigger profiles_touch before update on public.profiles for each row execute function app.touch_updated_at();
create trigger companies_audit after insert or update or delete on public.companies for each row execute function app.audit();
create trigger company_members_audit after insert or update or delete on public.company_members for each row execute function app.audit();

-- Perfil criado automaticamente quando o usuário se cadastra no Supabase Auth.
create or replace function app.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), lower(coalesce(new.email, '')))
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users for each row execute function app.handle_new_user();

create or replace function app.handle_user_email_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = lower(coalesce(new.email, '')) where id = new.id;
  return new;
end;
$$;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email) execute function app.handle_user_email_change();

-- Regras de membros: sempre existe ao menos um administrador ativo; ninguém se
-- desativa ou rebaixa a si mesmo; limite de usuários do plano.
create or replace function app.guard_members()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid := coalesce(new.company_id, old.company_id);
  v_max integer;
  v_count integer;
begin
  -- Exclusão da empresa inteira (cascata): nada a validar.
  if tg_op = 'DELETE' and not exists (select 1 from public.companies where id = v_company) then
    return old;
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.active and not old.active) then
    select p.max_users into v_max from public.companies c join public.plans p on p.id = c.plan_id where c.id = v_company;
    select count(*) into v_count from public.company_members where company_id = v_company and active;
    if v_max is not null and v_count >= v_max then
      raise exception 'Limite de % usuários do plano atingido. Faça upgrade do plano para adicionar mais usuários.', v_max using errcode = 'P0001';
    end if;
  end if;

  if tg_op in ('UPDATE', 'DELETE') and old.user_id = auth.uid()
     and (tg_op = 'DELETE' or not new.active or new.role <> old.role) then
    raise exception 'Você não pode alterar o próprio acesso. Peça a outro administrador.' using errcode = 'P0001';
  end if;

  if tg_op in ('UPDATE', 'DELETE') and old.role = 'admin' and old.active
     and (tg_op = 'DELETE' or not new.active or new.role <> 'admin') then
    if not exists (
      select 1 from public.company_members
      where company_id = v_company and active and role = 'admin' and user_id <> old.user_id
    ) then
      raise exception 'A empresa precisa de ao menos um administrador ativo.' using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;
create trigger company_members_guard before insert or update or delete on public.company_members
  for each row execute function app.guard_members();

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.plans enable row level security;
alter table public.profiles enable row level security;
alter table public.companies enable row level security;
alter table public.company_members enable row level security;
alter table public.subscriptions enable row level security;
alter table public.platform_admins enable row level security;
alter table public.audit_log enable row level security;

create policy plans_read on public.plans for select to authenticated using (active);

create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or app.shares_company(id) or app.is_platform_admin());
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy companies_read on public.companies for select to authenticated
  using (app.is_member(id) or app.is_platform_admin());
-- Somente o administrador da empresa altera configurações. Plano e status da
-- assinatura são protegidos por gatilho (apenas plataforma / gateway).
create policy companies_update on public.companies for update to authenticated
  using (app.has_role(id, '{admin}')) with check (app.has_role(id, '{admin}'));

create or replace function app.guard_company_billing()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.plan_id, new.subscription_status, new.trial_ends_at, new.is_demo, new.po_sequence)
     is distinct from (old.plan_id, old.subscription_status, old.trial_ends_at, old.is_demo, old.po_sequence)
     and coalesce(current_setting('app.trusted_context', true), '') <> 'on'
     and auth.uid() is not null and not app.is_platform_admin() then
    raise exception 'Plano e assinatura só podem ser alterados pela área de assinaturas.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger companies_guard_billing before update on public.companies
  for each row execute function app.guard_company_billing();

create policy members_read on public.company_members for select to authenticated
  using (app.is_member(company_id) or user_id = auth.uid() or app.is_platform_admin());
create policy members_insert on public.company_members for insert to authenticated
  with check (app.can_write(company_id, '{admin}'));
create policy members_update on public.company_members for update to authenticated
  using (app.has_role(company_id, '{admin}')) with check (app.has_role(company_id, '{admin}'));

create policy subscriptions_read on public.subscriptions for select to authenticated
  using (app.has_role(company_id, '{admin}') or app.is_platform_admin());

create policy platform_admins_read on public.platform_admins for select to authenticated
  using (user_id = auth.uid());

create policy audit_read on public.audit_log for select to authenticated
  using (app.has_role(company_id, '{admin,manager}'));

-- -----------------------------------------------------------------------------
-- Cadastro de empresa (onboarding): cria empresa, admin, depósito e assinatura
-- de avaliação. Executada pelo próprio usuário autenticado.
-- -----------------------------------------------------------------------------
create or replace function public.create_company(p_name text, p_legal_name text default null, p_cnpj text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_cnpj text := nullif(regexp_replace(coalesce(p_cnpj, ''), '\D', '', 'g'), '');
begin
  if auth.uid() is null then
    raise exception 'Sessão expirada. Entre novamente.' using errcode = '28000';
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'Informe o nome da empresa.' using errcode = 'P0001';
  end if;
  if v_cnpj is not null and length(v_cnpj) <> 14 then
    raise exception 'CNPJ deve ter 14 dígitos.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.companies where created_by = auth.uid()) >= 5 then
    raise exception 'Limite de empresas criadas por usuário atingido. Fale com o suporte.' using errcode = 'P0001';
  end if;
  if v_cnpj is not null and exists (select 1 from public.companies where cnpj = v_cnpj and not is_demo) then
    raise exception 'Já existe uma empresa cadastrada com este CNPJ.' using errcode = 'P0001';
  end if;

  insert into public.companies (name, legal_name, cnpj, created_by)
  values (trim(p_name), nullif(trim(coalesce(p_legal_name, '')), ''), v_cnpj, auth.uid())
  returning id into v_id;

  insert into public.company_members (company_id, user_id, role, created_by) values (v_id, auth.uid(), 'admin', auth.uid());
  insert into public.subscriptions (company_id, plan_id, status, current_period_start, current_period_end)
  values (v_id, 'profissional', 'trialing', now(), now() + interval '14 days');
  insert into public.warehouses (company_id, name, code, is_default) values (v_id, 'Depósito principal', 'PRINCIPAL', true);
  return v_id;
end;
$$;
